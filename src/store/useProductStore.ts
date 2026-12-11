import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { RealtimeChannel } from '@supabase/supabase-js'
import type { Product } from '../types'
import { supabase } from '../lib/supabase'
import { schrijf } from '../lib/beheer'
import { useAppStore } from './useAppStore'


// eslint-disable-next-line @typescript-eslint/no-explicit-any
function dbToProduct(row: any): Product {
  return {
    id: row.id as string,
    naam: row.naam as string,
    prijs: Number(row.prijs),
    categorie: row.categorie as string,
    prijsType: (row.prijs_type as 'stuk' | 'kg') ?? 'stuk',
    btw: (row.btw as 0 | 9 | 21) ?? 9,
    kleur: (row.kleur as string) ?? undefined,
    // Backward compat: oud formaat had 'meerprijs', nieuw formaat heeft 'prijs'
    // variaties/extras kunnen als JSON string binnenkomen vanuit Supabase
    variaties: (typeof row.variaties === 'string' ? JSON.parse(row.variaties) : row.variaties ?? [])
      .map((v: { id: string; naam: string; prijs?: number; meerprijs?: number }) => ({
        id: v.id,
        naam: v.naam,
        prijs: v.prijs ?? v.meerprijs ?? 0,
      })),
    extras: typeof row.extras === 'string' ? JSON.parse(row.extras) : (row.extras ?? []),
    keukenbon: Boolean(row.keukenbon),
  }
}

interface ProductStore {
  producten: Product[]
  _channel: RealtimeChannel | null
  voegProductToe: (product: Omit<Product, 'id'>) => Promise<boolean>
  updateProduct: (id: string, updates: Partial<Omit<Product, 'id'>>) => Promise<boolean>
  verwijderProduct: (id: string) => Promise<boolean>
  /** Keukenbon voor meerdere producten tegelijk aan/uit (bijv. een hele categorie) */
  zetKeukenbon: (ids: string[], aan: boolean) => Promise<boolean>
  initialiseer: (storeId: string) => Promise<void>
}

export const useProductStore = create<ProductStore>()(
  persist(
  (set, get) => ({
      producten: [],
      _channel: null,

      voegProductToe: async (product) => {
        const storeId = useAppStore.getState().currentStoreId
        if (!supabase || !storeId) {
          set((state) => ({ producten: [...state.producten, { ...product, id: crypto.randomUUID() }] }))
          return true
        }
        const data = await schrijf('Product toevoegen', () => supabase!
          .from('products')
          .insert({
            store_id: storeId,
            naam: product.naam,
            prijs: product.prijs,
            categorie: product.categorie,
            prijs_type: product.prijsType,
            btw: product.btw,
            kleur: product.kleur ?? null,
            aktief: true,
            variaties: JSON.stringify(product.variaties ?? []),
            extras: JSON.stringify(product.extras ?? []),
            keukenbon: product.keukenbon ?? false,
          })
          .select()
          .single())
        if (!data) return false
        set((state) => {
          if (state.producten.some((p) => p.id === data.id)) return state
          return { producten: [...state.producten, dbToProduct(data)] }
        })
        return true
      },

      updateProduct: async (id, updates) => {
        if (supabase && useAppStore.getState().currentStoreId) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const dbUpdates: Record<string, any> = {}
          if (updates.naam !== undefined) dbUpdates.naam = updates.naam
          if (updates.prijs !== undefined) dbUpdates.prijs = updates.prijs
          if (updates.categorie !== undefined) dbUpdates.categorie = updates.categorie
          if (updates.prijsType !== undefined) dbUpdates.prijs_type = updates.prijsType
          if (updates.btw !== undefined) dbUpdates.btw = updates.btw
          if (updates.kleur !== undefined) dbUpdates.kleur = updates.kleur
          if (updates.variaties !== undefined) dbUpdates.variaties = JSON.stringify(updates.variaties)
          if (updates.extras !== undefined) dbUpdates.extras = JSON.stringify(updates.extras)
          if (updates.keukenbon !== undefined) dbUpdates.keukenbon = updates.keukenbon
          const ok = await schrijf('Product opslaan', () => supabase!.from('products').update(dbUpdates).eq('id', id))
          if (!ok) return false
        }
        set((state) => ({
          producten: state.producten.map((p) => (p.id === id ? { ...p, ...updates } : p)),
        }))
        return true
      },

      zetKeukenbon: async (ids, aan) => {
        if (ids.length === 0) return true
        if (supabase && useAppStore.getState().currentStoreId) {
          const ok = await schrijf('Keukenbon instellen', () => supabase!.from('products').update({ keukenbon: aan }).in('id', ids))
          if (!ok) return false
        }
        const set_ = new Set(ids)
        set((state) => ({
          producten: state.producten.map((p) => (set_.has(p.id) ? { ...p, keukenbon: aan } : p)),
        }))
        return true
      },

      verwijderProduct: async (id) => {
        if (supabase && useAppStore.getState().currentStoreId) {
          const ok = await schrijf('Product verwijderen', () => supabase!.from('products').update({ aktief: false }).eq('id', id))
          if (!ok) return false
        }
        set((state) => ({ producten: state.producten.filter((p) => p.id !== id) }))
        return true
      },

initialiseer: async (storeId: string) => {
        if (!supabase) return

        const { _channel } = get()
        if (_channel) await supabase.removeChannel(_channel)

        const { data, error } = await supabase
          .from('products')
          .select('*')
          .eq('store_id', storeId)
          .eq('aktief', true)
        if (error) { console.error('[Producten] Fout bij laden:', error); return }

        set({ producten: data.map(dbToProduct) })

        const channel = supabase
          .channel(`store-products-${storeId}`)
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'products', filter: `store_id=eq.${storeId}` },
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (payload: any) => {
              if (payload.eventType === 'INSERT' && payload.new.aktief) {
                set((s) => {
                  if (s.producten.some((p) => p.id === payload.new.id)) return s
                  return { producten: [...s.producten, dbToProduct(payload.new)] }
                })
              } else if (payload.eventType === 'UPDATE') {
                if (!payload.new.aktief) {
                  set((s) => ({ producten: s.producten.filter((p) => p.id !== payload.new.id) }))
                } else {
                  set((s) => ({
                    producten: s.producten.map((p) => p.id === payload.new.id ? dbToProduct(payload.new) : p),
                  }))
                }
              } else if (payload.eventType === 'DELETE') {
                set((s) => ({ producten: s.producten.filter((p) => p.id !== payload.old.id) }))
              }
            }
          )
          .subscribe()

        set({ _channel: channel })
      },
  }),
  {
    // Lokale kopie: de kassa start ook zonder internet met de laatst bekende producten
    name: 'pos-producten',
    version: 4,
    partialize: (state) => ({ producten: state.producten }),
    migrate: (oud) => ({ producten: (oud as { producten?: unknown[] })?.producten ?? [] }) as never,
  },
  ),
)
