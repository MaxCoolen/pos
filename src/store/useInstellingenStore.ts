import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { supabase } from '../lib/supabase'
import { useAppStore } from './useAppStore'
import { schrijf } from '../lib/beheer'
import { toonMelding } from './useMeldingStore'

export type ThemaModus = 'light' | 'dark' | 'auto'

export interface Instellingen {
  bedrijfsnaam: string
  btwStandaard: 9 | 21
  adres: string
  postcode: string
  plaats: string
  telefoon: string
  email: string
  btwNummer: string
  kvkNummer: string
  logo: string | null
  bonHeader: string
  bonFooter: string
  bonQrUrl: string
  categorieReset: boolean
  geluid: boolean
  thema: ThemaModus
  klantenschermAutoOpen: boolean
  // ── Apparaat: bonprinter (alleen lokaal, nooit gesynchroniseerd) ──
  /** Windows-printernaam van de thermische bonprinter; leeg = geen printer */
  bonprinter: string
  /** Tekens per regel: 48 = 80 mm-papier, 32 = 58 mm */
  bonBreedte: 48 | 32
  /** Kassalade openen bij contant (en het contante deel van gesplitst) */
  kassaladeAuto: boolean
}

interface InstellingenStore extends Instellingen {
  update: (updates: Partial<Instellingen>) => void
  initialiseer: (storeId: string) => Promise<void>
}

/**
 * Berekent het actieve thema op basis van de instelling en (bij 'auto') de systeemtijd.
 * Automatisch: licht tussen 07:00–20:00, donker buiten die tijden.
 */
export function berekenActiefThema(thema: ThemaModus): 'light' | 'dark' {
  if (thema === 'dark') return 'dark'
  if (thema === 'light') return 'light'
  const uur = new Date().getHours()
  return uur >= 7 && uur < 20 ? 'light' : 'dark'
}

// Gedeelde instellingen (staan in Supabase). Apparaat-instellingen zoals geluid,
// thema en klantenscherm blijven lokaal en staan hier bewust niet in.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function naarDb(u: Partial<Instellingen>): Record<string, any> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db: Record<string, any> = {}
  if (u.bedrijfsnaam !== undefined) db.bedrijfsnaam = u.bedrijfsnaam
  if (u.adres !== undefined) db.adres = u.adres
  if (u.postcode !== undefined) db.postcode = u.postcode
  if (u.plaats !== undefined) db.plaats = u.plaats
  if (u.telefoon !== undefined) db.telefoon = u.telefoon
  if (u.email !== undefined) db.email = u.email
  if (u.btwNummer !== undefined) db.btw_nummer = u.btwNummer
  if (u.kvkNummer !== undefined) db.kvk_nummer = u.kvkNummer
  if (u.logo !== undefined) db.logo_url = u.logo
  if (u.bonHeader !== undefined) db.bon_header = u.bonHeader
  if (u.bonFooter !== undefined) db.bon_footer = u.bonFooter
  if (u.bonQrUrl !== undefined) db.bon_qr_url = u.bonQrUrl
  if (u.btwStandaard !== undefined) db.btw_standaard = u.btwStandaard
  return db
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let wachtend: Record<string, any> = {}
let opslaanTimer: ReturnType<typeof setTimeout> | null = null

export const useInstellingenStore = create<InstellingenStore>()(
  persist(
    (set, get) => ({
      bedrijfsnaam: 'Mijn POS',
      btwStandaard: 9,
      adres: '',
      postcode: '',
      plaats: '',
      telefoon: '',
      email: '',
      btwNummer: '',
      kvkNummer: '',
      logo: null,
      bonHeader: '',
      bonFooter: 'Bedankt voor uw bezoek!',
      bonQrUrl: '',
      categorieReset: false,
      geluid: false,
      thema: 'light',
      klantenschermAutoOpen: true,
      bonprinter: '',
      bonBreedte: 48,
      kassaladeAuto: true,

      update: (updates) => {
        const storeId = useAppStore.getState().currentStoreId
        const db = naarDb(updates)
        // Alleen apparaat-instellingen (geluid, klantenscherm…) of geen Supabase: direct lokaal
        if (Object.keys(db).length === 0 || !supabase || !storeId) {
          set(updates)
          return
        }
        if (!navigator.onLine) {
          toonMelding('Geen internet — bedrijfs- en bongegevens wijzigen kan alleen online.', 'fout')
          return
        }
        set(updates)
        // Toetsaanslagen bundelen tot één opslag
        wachtend = { ...wachtend, ...db }
        if (opslaanTimer) clearTimeout(opslaanTimer)
        opslaanTimer = setTimeout(() => {
          const payload = wachtend
          wachtend = {}
          opslaanTimer = null
          void schrijf('Instellingen opslaan', () =>
            supabase!.from('store_settings').upsert({ store_id: storeId, ...payload }, { onConflict: 'store_id' }),
          ).then((ok) => {
            // Mislukt → terug naar wat er écht in de database staat
            if (!ok) void get().initialiseer(storeId)
          })
        }, 800)
      },

      initialiseer: async (storeId: string) => {
        if (!supabase) return
        if (opslaanTimer) return // er staat nog een wijziging klaar; niet overschrijven
        const { data, error } = await supabase
          .from('store_settings')
          .select('*')
          .eq('store_id', storeId)
          .maybeSingle()
        if (error) return // geen verbinding: lokale kopie blijft staan
        if (!data) {
          await supabase.from('store_settings').insert({ store_id: storeId })
          return
        }
        set({
          bedrijfsnaam: data.bedrijfsnaam ?? 'Mijn POS',
          adres: data.adres ?? '',
          postcode: data.postcode ?? '',
          plaats: data.plaats ?? '',
          telefoon: data.telefoon ?? '',
          email: data.email ?? '',
          btwNummer: data.btw_nummer ?? '',
          kvkNummer: data.kvk_nummer ?? '',
          logo: data.logo_url ?? null,
          bonHeader: data.bon_header ?? '',
          bonFooter: data.bon_footer ?? 'Bedankt voor uw bezoek!',
          bonQrUrl: data.bon_qr_url ?? '',
          btwStandaard: (data.btw_standaard as 9 | 21) ?? 9,
        })
      },
    }),
    {
      name: 'pos-instellingen',
      version: 1,
      // v1 (nieuw ontwerp): licht is de standaard; het oude 'auto' wordt eenmalig licht
      migrate: (oud, versie) => {
        const s = (oud ?? {}) as Partial<InstellingenStore>
        if (versie < 1 && (s.thema === 'auto' || !s.thema)) s.thema = 'light'
        return s as InstellingenStore
      },
    }
  )
)
