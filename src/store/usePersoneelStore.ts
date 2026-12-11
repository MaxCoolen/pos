import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { schrijf } from '../lib/beheer'
import { useAppStore } from './useAppStore'

export type MedewerkerRol = 'admin' | 'medewerker'

export interface Medewerker {
  id: string
  naam: string
  initialen: string
  kleur: string
  rol: MedewerkerRol
}

const KLEUREN = ['#3B82F6', '#10B981', '#F59E0B', '#8B5CF6', '#EF4444', '#EC4899', '#14B8A6', '#F97316']
export { KLEUREN as MEDEWERKER_KLEUREN }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function dbToMedewerker(row: any): Medewerker {
  return {
    id: row.id as string,
    naam: row.naam as string,
    initialen: row.initialen as string,
    kleur: row.kleur as string,
    rol: (row.rol as MedewerkerRol) ?? 'medewerker',
  }
}

interface PersoneelStore {
  medewerkers: Medewerker[]
  activeMedewerkerId: string | null
  _channel: RealtimeChannel | null
  setActiveMedewerker: (id: string | null) => void
  voegMedewerkerToe: (m: Omit<Medewerker, 'id'>) => Promise<boolean>
  updateMedewerker: (id: string, updates: Partial<Omit<Medewerker, 'id'>>) => Promise<boolean>
  verwijderMedewerker: (id: string) => Promise<boolean>
  initialiseer: (storeId: string) => Promise<void>
}

export const usePersoneelStore = create<PersoneelStore>()(
  persist(
    (set, get) => ({
      medewerkers: [],
      activeMedewerkerId: null,
      _channel: null,

      setActiveMedewerker: (id) => set({ activeMedewerkerId: id }),

      voegMedewerkerToe: async (m) => {
        const storeId = useAppStore.getState().currentStoreId
        if (!supabase || !storeId) {
          set((state) => ({ medewerkers: [...state.medewerkers, { ...m, id: crypto.randomUUID() }] }))
          return true
        }
        const data = await schrijf('Medewerker toevoegen', () => supabase!
          .from('employees')
          .insert({ store_id: storeId, naam: m.naam, initialen: m.initialen, kleur: m.kleur, rol: m.rol, aktief: true })
          .select()
          .single())
        if (!data) return false
        // Realtime kan dezelfde rij ook al hebben toegevoegd → niet dubbel
        set((state) => {
          if (state.medewerkers.some((x) => x.id === data.id)) return state
          return { medewerkers: [...state.medewerkers, dbToMedewerker(data)] }
        })
        return true
      },

      updateMedewerker: async (id, updates) => {
        if (supabase && useAppStore.getState().currentStoreId) {
          const ok = await schrijf('Medewerker opslaan', () => supabase!.from('employees').update(updates).eq('id', id))
          if (!ok) return false
        }
        set((state) => ({
          medewerkers: state.medewerkers.map((m) => (m.id === id ? { ...m, ...updates } : m)),
        }))
        return true
      },

      verwijderMedewerker: async (id) => {
        if (supabase && useAppStore.getState().currentStoreId) {
          const ok = await schrijf('Medewerker verwijderen', () => supabase!.from('employees').update({ aktief: false }).eq('id', id))
          if (!ok) return false
        }
        set((state) => ({
          medewerkers: state.medewerkers.filter((m) => m.id !== id),
          activeMedewerkerId: state.activeMedewerkerId === id ? null : state.activeMedewerkerId,
        }))
        return true
      },

initialiseer: async (storeId: string) => {
        if (!supabase) return

        const { _channel } = get()
        if (_channel) await supabase.removeChannel(_channel)

        const { data, error } = await supabase
          .from('employees')
          .select('*')
          .eq('store_id', storeId)
          .eq('aktief', true)
        if (error) { console.error('[Personeel] Fout bij laden:', error); return }
        if (data) set({ medewerkers: data.map(dbToMedewerker) })

        const channel = supabase
          .channel(`store-employees-${storeId}`)
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'employees', filter: `store_id=eq.${storeId}` },
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (payload: any) => {
              if (payload.eventType === 'INSERT' && payload.new.aktief) {
                set((s) => s.medewerkers.some((m) => m.id === payload.new.id)
                  ? s
                  : { medewerkers: [...s.medewerkers, dbToMedewerker(payload.new)] })
              } else if (payload.eventType === 'UPDATE') {
                if (!payload.new.aktief) {
                  set((s) => ({ medewerkers: s.medewerkers.filter((m) => m.id !== payload.new.id) }))
                } else {
                  set((s) => ({
                    medewerkers: s.medewerkers.map((m) =>
                      m.id === payload.new.id ? dbToMedewerker(payload.new) : m
                    ),
                  }))
                }
              } else if (payload.eventType === 'DELETE') {
                set((s) => ({ medewerkers: s.medewerkers.filter((m) => m.id !== payload.old.id) }))
              }
            }
          )
          .subscribe()

        set({ _channel: channel })
      },
    }),
    {
      name: 'pos-personeel',
      version: 2,
      partialize: (s) => ({ medewerkers: s.medewerkers }),
      migrate: (stored: unknown) => {
        const state = stored as { medewerkers?: Medewerker[] } | null
        if (!Array.isArray(state?.medewerkers)) return { medewerkers: [] }
        return {
          ...state,
          medewerkers: state!.medewerkers.map((m) => ({
            ...m,
            rol: (m as Medewerker & { rol?: MedewerkerRol }).rol ?? 'medewerker',
          })),
        }
      },
    }
  )
)
