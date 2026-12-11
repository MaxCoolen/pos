import { create } from 'zustand'
import { persist, type PersistStorage } from 'zustand/middleware'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { schrijf } from '../lib/beheer'
import { useAppStore } from './useAppStore'
import { verwijderPromoVideo } from '../lib/promoVideo'

export type PromotieType = 'afbeelding' | 'video' | 'tekst'

export interface Promotie {
  id: string
  type: PromotieType
  // afbeelding
  afbeelding?: string      // base64 data URL
  // video
  videoUrl?: string
  // tekst
  tekst?: string
  achtergrondKleur: string // hex
  tekstKleur: string       // hex
  // shared
  actief: boolean
}

interface PromoStore {
  promoties: Promotie[]
  _channel: RealtimeChannel | null
  voegToe: (p: Omit<Promotie, 'id'>) => Promise<boolean>
  update: (id: string, updates: Partial<Omit<Promotie, 'id'>>) => Promise<boolean>
  verwijder: (id: string) => Promise<boolean>
  toggleActief: (id: string) => Promise<boolean>
  initialiseer: (storeId: string) => Promise<void>
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function dbToPromotie(row: any): Promotie {
  return {
    id:               row.id as string,
    type:             row.type as PromotieType,
    afbeelding:       row.afbeelding ?? undefined,
    videoUrl:         row.video_url ?? undefined,
    tekst:            row.tekst ?? undefined,
    achtergrondKleur: row.achtergrond_kleur as string,
    tekstKleur:       row.tekst_kleur as string,
    actief:           row.actief as boolean,
  }
}

// Lokale kopie zodat het klantenscherm ook zonder internet promoties toont.
// LET OP: niet 'pos-promoties' gebruiken; die oude sleutel wordt bij het laden
// naar Supabase gemigreerd en daarna gewist.
export const PROMO_CACHE_KEY = 'pos-promo-cache'
// Foto's zijn groot (base64). Boven deze grens bewaren we alleen tekst/video,
// zodat de opslag nooit vol raakt ten koste van de outbox met verkopen.
const MAX_CACHE_TEKENS = 1_500_000

const promoOpslag: PersistStorage<{ promoties: Promotie[] }> = {
  getItem: (name) => {
    try {
      const raw = localStorage.getItem(name)
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  },
  setItem: (name, value) => {
    let json = JSON.stringify(value)
    if (json.length > MAX_CACHE_TEKENS) {
      json = JSON.stringify({ ...value, state: { promoties: value.state.promoties.filter((p) => p.type !== 'afbeelding') } })
    }
    try { localStorage.setItem(name, json) } catch { localStorage.removeItem(name) }
  },
  removeItem: (name) => localStorage.removeItem(name),
}

export const usePromoStore = create<PromoStore>()(
  persist(
  (set, get) => ({
    promoties: [],
    _channel: null,

    voegToe: async (p) => {
      const storeId = useAppStore.getState().currentStoreId
      if (!supabase || !storeId) {
        set((state) => ({ promoties: [...state.promoties, { ...p, id: crypto.randomUUID() }] }))
        return true
      }
      const data = await schrijf('Promotie toevoegen', () => supabase!
        .from('promotions')
        .insert({
          store_id:          storeId,
          type:              p.type,
          afbeelding:        p.afbeelding ?? null,
          video_url:         p.videoUrl ?? null,
          tekst:             p.tekst ?? null,
          achtergrond_kleur: p.achtergrondKleur,
          tekst_kleur:       p.tekstKleur,
          actief:            p.actief,
        })
        .select()
        .single())
      if (!data) return false
      set((state) => {
        if (state.promoties.some((x) => x.id === data.id)) return state
        return { promoties: [...state.promoties, dbToPromotie(data)] }
      })
      return true
    },

    update: async (id, updates) => {
      const oudeVideo = get().promoties.find((p) => p.id === id)?.videoUrl
      if (supabase && useAppStore.getState().currentStoreId) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const dbUpdates: Record<string, any> = {}
        if (updates.type             !== undefined) dbUpdates.type              = updates.type
        if (updates.afbeelding       !== undefined) dbUpdates.afbeelding        = updates.afbeelding ?? null
        if (updates.videoUrl         !== undefined) dbUpdates.video_url         = updates.videoUrl || null
        if (updates.tekst            !== undefined) dbUpdates.tekst             = updates.tekst ?? null
        if (updates.achtergrondKleur !== undefined) dbUpdates.achtergrond_kleur = updates.achtergrondKleur
        if (updates.tekstKleur       !== undefined) dbUpdates.tekst_kleur       = updates.tekstKleur
        if (updates.actief           !== undefined) dbUpdates.actief            = updates.actief
        if (Object.keys(dbUpdates).length > 0) {
          const ok = await schrijf('Promotie opslaan', () => supabase!.from('promotions').update(dbUpdates).eq('id', id))
          if (!ok) return false
        }
      }
      set((state) => ({
        promoties: state.promoties.map((p) => (p.id === id ? { ...p, ...updates } : p)),
      }))
      // Video vervangen (of type gewijzigd): het oude bestand opruimen
      const nieuweVideo = get().promoties.find((p) => p.id === id)?.videoUrl
      if (oudeVideo && oudeVideo !== nieuweVideo) void verwijderPromoVideo(oudeVideo)
      return true
    },

    verwijder: async (id) => {
      const video = get().promoties.find((p) => p.id === id)?.videoUrl
      if (supabase && useAppStore.getState().currentStoreId) {
        const ok = await schrijf('Promotie verwijderen', () => supabase!.from('promotions').delete().eq('id', id))
        if (!ok) return false
      }
      set((state) => ({ promoties: state.promoties.filter((p) => p.id !== id) }))
      void verwijderPromoVideo(video)
      return true
    },

    toggleActief: async (id) => {
      const promotie = get().promoties.find((p) => p.id === id)
      if (!promotie) return false
      return get().update(id, { actief: !promotie.actief })
    },

initialiseer: async (storeId: string) => {
      if (!supabase) return

      // Verwijder bestaand kanaal
      const { _channel } = get()
      if (_channel) await supabase.removeChannel(_channel)

      // ── Eenmalige migratie van localStorage ──────────────────────────────────
      const lsSleutel = 'pos-promoties'
      const lsRaw = localStorage.getItem(lsSleutel)
      if (lsRaw) {
        try {
          const parsed = JSON.parse(lsRaw) as { state?: { promoties?: Promotie[] } }
          const lokalePromooties = parsed?.state?.promoties ?? []
          if (lokalePromooties.length > 0) {
            console.log(`[Promoties] ${lokalePromooties.length} promotie(s) migreren vanuit localStorage…`)
            for (const p of lokalePromooties) {
              await supabase.from('promotions').upsert({
                id:               p.id,
                store_id:         storeId,
                type:             p.type,
                afbeelding:       p.afbeelding ?? null,
                video_url:        p.videoUrl ?? null,
                tekst:            p.tekst ?? null,
                achtergrond_kleur: p.achtergrondKleur,
                tekst_kleur:      p.tekstKleur,
                actief:           p.actief,
              }, { onConflict: 'id' })
            }
            localStorage.removeItem(lsSleutel)
            console.log('[Promoties] Migratie voltooid, localStorage geleegd.')
          } else {
            localStorage.removeItem(lsSleutel)
          }
        } catch {
          localStorage.removeItem(lsSleutel)
        }
      }

      // ── Laad promoties uit Supabase ───────────────────────────────────────────
      const { data, error } = await supabase
        .from('promotions')
        .select('*')
        .eq('store_id', storeId)
        .order('volgorde', { ascending: true })
      if (error) { console.error('[Promoties] Laden mislukt:', error); return }

      set({ promoties: data.map(dbToPromotie) })

      // ── Realtime-kanaal ───────────────────────────────────────────────────────
      const channel = supabase
        .channel(`store-promotions-${storeId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'promotions', filter: `store_id=eq.${storeId}` },
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (payload: any) => {
            if (payload.eventType === 'INSERT') {
              set((s) => {
                if (s.promoties.some((p) => p.id === payload.new.id)) return s
                return { promoties: [...s.promoties, dbToPromotie(payload.new)] }
              })
            } else if (payload.eventType === 'UPDATE') {
              set((s) => ({
                promoties: s.promoties.map((p) =>
                  p.id === payload.new.id ? dbToPromotie(payload.new) : p
                ),
              }))
            } else if (payload.eventType === 'DELETE') {
              set((s) => ({ promoties: s.promoties.filter((p) => p.id !== payload.old.id) }))
            }
          }
        )
        .subscribe()

      set({ _channel: channel })
    },
  }),
  {
    name: PROMO_CACHE_KEY,
    version: 1,
    storage: promoOpslag,
    partialize: (state) => ({ promoties: state.promoties }),
  },
  ),
)

export const PROMO_KLEUREN = [
  { bg: '#1e293b', tekst: '#ffffff', label: 'Donker' },
  { bg: '#1d4ed8', tekst: '#ffffff', label: 'Blauw' },
  { bg: '#15803d', tekst: '#ffffff', label: 'Groen' },
  { bg: '#b45309', tekst: '#ffffff', label: 'Oranje' },
  { bg: '#7c3aed', tekst: '#ffffff', label: 'Paars' },
  { bg: '#be123c', tekst: '#ffffff', label: 'Rood' },
  { bg: '#fef9c3', tekst: '#1e293b', label: 'Geel' },
  { bg: '#f0fdf4', tekst: '#14532d', label: 'Lichtgroen' },
]
