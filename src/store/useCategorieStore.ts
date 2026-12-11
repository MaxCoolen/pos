import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { RealtimeChannel } from '@supabase/supabase-js'
import type { Categorie } from '../types'
import { supabase } from '../lib/supabase'
import { schrijf } from '../lib/beheer'
import { useAppStore } from './useAppStore'
import { useProductStore } from './useProductStore'
import { toonMelding } from './useMeldingStore'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function dbToCategorie(row: any): Categorie {
  return {
    id: row.id as string,
    naam: row.naam as string,
    kleur: row.kleur as string,
    volgorde: row.volgorde as number,
  }
}

function gesorteerd(lijst: Categorie[]): Categorie[] {
  return [...lijst].sort((a, b) => a.volgorde - b.volgorde)
}

interface CategorieStore {
  categorieen: Categorie[]
  _channel: RealtimeChannel | null
  voegCategorieToe: (cat: Omit<Categorie, 'id' | 'volgorde'>) => Promise<boolean>
  updateCategorie: (id: string, updates: Partial<Omit<Categorie, 'id'>>) => Promise<boolean>
  verwijderCategorie: (id: string) => Promise<boolean>
  verplaatsOmhoog: (id: string) => Promise<boolean>
  verplaatsOmlaag: (id: string) => Promise<boolean>
  initialiseer: (storeId: string) => Promise<void>
}

export const useCategorieStore = create<CategorieStore>()(
  persist(
  (set, get) => ({
      categorieen: [],
      _channel: null,

      voegCategorieToe: async (cat) => {
        const storeId = useAppStore.getState().currentStoreId
        const maxVolgorde = Math.max(0, ...get().categorieen.map((c) => c.volgorde))
        if (!supabase || !storeId) {
          set((state) => ({
            categorieen: [...state.categorieen, { ...cat, id: crypto.randomUUID(), volgorde: maxVolgorde + 1 }],
          }))
          return true
        }
        const data = await schrijf('Categorie toevoegen', () => supabase!
          .from('categories')
          .insert({ store_id: storeId, naam: cat.naam, kleur: cat.kleur, volgorde: maxVolgorde + 1 })
          .select()
          .single())
        if (!data) return false
        set((s) => {
          if (s.categorieen.some((c) => c.id === data.id)) return s
          return { categorieen: [...s.categorieen, dbToCategorie(data)] }
        })
        return true
      },

      updateCategorie: async (id, updates) => {
        const oud = get().categorieen.find((c) => c.id === id)
        const storeId = useAppStore.getState().currentStoreId
        const hernoemd = !!oud && updates.naam !== undefined && updates.naam !== oud.naam
        if (hernoemd && get().categorieen.some((c) => c.id !== id && c.naam === updates.naam)) {
          toonMelding(`Er bestaat al een categorie "${updates.naam}".`, 'fout')
          return false
        }
        if (supabase && storeId) {
          const ok = await schrijf('Categorie opslaan', () => supabase!.from('categories').update(updates).eq('id', id))
          if (!ok) return false
          // Producten verwijzen naar de categorie op naam: bij hernoemen meenemen
          if (hernoemd) {
            const ok2 = await schrijf('Producten naar nieuwe categorienaam', () => supabase!
              .from('products').update({ categorie: updates.naam }).eq('store_id', storeId).eq('categorie', oud!.naam))
            if (!ok2) {
              await supabase.from('categories').update({ naam: oud!.naam }).eq('id', id)
              return false
            }
          }
        }
        set((state) => ({
          categorieen: state.categorieen.map((c) => (c.id === id ? { ...c, ...updates } : c)),
        }))
        if (hernoemd) {
          useProductStore.setState((ps) => ({
            producten: ps.producten.map((p) => (p.categorie === oud!.naam ? { ...p, categorie: updates.naam! } : p)),
          }))
        }
        return true
      },

      verwijderCategorie: async (id) => {
        const cat = get().categorieen.find((c) => c.id === id)
        const aantal = cat ? useProductStore.getState().producten.filter((p) => p.categorie === cat.naam).length : 0
        if (aantal > 0) {
          toonMelding(`${cat!.naam} bevat nog ${aantal} product${aantal === 1 ? '' : 'en'}. Verplaats of verwijder die eerst.`, 'fout')
          return false
        }
        if (supabase && useAppStore.getState().currentStoreId) {
          const ok = await schrijf('Categorie verwijderen', () => supabase!.from('categories').delete().eq('id', id))
          if (!ok) return false
        }
        set((state) => ({ categorieen: state.categorieen.filter((c) => c.id !== id) }))
        return true
      },

      verplaatsOmhoog: async (id) => {
        const sorted = gesorteerd(get().categorieen)
        const idx = sorted.findIndex((c) => c.id === id)
        if (idx <= 0) return false
        return wissel(sorted[idx]!, sorted[idx - 1]!)
      },

      verplaatsOmlaag: async (id) => {
        const sorted = gesorteerd(get().categorieen)
        const idx = sorted.findIndex((c) => c.id === id)
        if (idx < 0 || idx >= sorted.length - 1) return false
        return wissel(sorted[idx]!, sorted[idx + 1]!)
      },

initialiseer: async (storeId: string) => {
        if (!supabase) return

        const { _channel } = get()
        if (_channel) await supabase.removeChannel(_channel)

        const { data, error } = await supabase
          .from('categories')
          .select('*')
          .eq('store_id', storeId)
          .order('volgorde')
        if (error) { console.error('[Categorieën] Fout bij laden:', error); return }

        set({ categorieen: data.map(dbToCategorie) })

        const channel = supabase
          .channel(`store-categories-${storeId}`)
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'categories', filter: `store_id=eq.${storeId}` },
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (payload: any) => {
              if (payload.eventType === 'INSERT') {
                set((s) => {
                  if (s.categorieen.some((c) => c.id === payload.new.id)) return s
                  return { categorieen: [...s.categorieen, dbToCategorie(payload.new)] }
                })
              } else if (payload.eventType === 'UPDATE') {
                set((s) => ({
                  categorieen: s.categorieen.map((c) =>
                    c.id === payload.new.id ? dbToCategorie(payload.new) : c
                  ),
                }))
              } else if (payload.eventType === 'DELETE') {
                set((s) => ({ categorieen: s.categorieen.filter((c) => c.id !== payload.old.id) }))
              }
            }
          )
          .subscribe()

        set({ _channel: channel })
      },
  }),
  {
    // Lokale kopie: de kassa start ook zonder internet met de laatst bekende categorieen
    name: 'pos-categorieen',
    version: 4,
    partialize: (state) => ({ categorieen: state.categorieen }),
    migrate: (oud) => ({ categorieen: (oud as { categorieen?: unknown[] })?.categorieen ?? [] }) as never,
  },
  ),
)

/** Wisselt de volgorde van twee categorieën; draait de eerste terug als de tweede mislukt. */
async function wissel(a: Categorie, b: Categorie): Promise<boolean> {
  if (supabase && useAppStore.getState().currentStoreId) {
    const ok1 = await schrijf('Volgorde wijzigen', () => supabase!.from('categories').update({ volgorde: b.volgorde }).eq('id', a.id))
    if (!ok1) return false
    const ok2 = await schrijf('Volgorde wijzigen', () => supabase!.from('categories').update({ volgorde: a.volgorde }).eq('id', b.id))
    if (!ok2) {
      await supabase.from('categories').update({ volgorde: a.volgorde }).eq('id', a.id)
      return false
    }
  }
  useCategorieStore.setState((s) => ({
    categorieen: s.categorieen.map((c) =>
      c.id === a.id ? { ...c, volgorde: b.volgorde } : c.id === b.id ? { ...c, volgorde: a.volgorde } : c),
  }))
  return true
}
