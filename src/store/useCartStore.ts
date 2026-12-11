import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { BestelType, CartItem, Product, ProductVariatie, ProductExtra } from '../types'
import { usePersoneelStore } from './usePersoneelStore'

// Eén winkelwagen per medewerker (zoals bij Avery Berkel-kassa's): wisselt de
// actieve medewerker, dan wordt de huidige wagen geparkeerd en die van de nieuwe
// medewerker geladen. Alles leeft lokaal op dit apparaat (geen netwerk nodig) en
// wordt in localStorage bewaard, zodat een herstart geen bestelling wist.
//
// `items` is altijd de wagen van de actieve medewerker; alle bestaande code
// (Cart, BetalingModal, klantenscherm) werkt daardoor ongewijzigd.

interface CartStore {
  items: CartItem[]
  geselecteerdId: string | null
  /** Medewerker van wie `items` is */
  eigenaarId: string | null
  /** Geparkeerde wagens van de andere medewerkers */
  geparkeerd: Record<string, CartItem[]>
  /** Afhalen of hier eten; terug naar 'afhalen' na elke bestelling */
  bestelType: BestelType
  zetBestelType: (t: BestelType) => void
  voegToe: (product: Product, variatie?: ProductVariatie | null, extras?: ProductExtra[]) => void
  verwijder: (productId: string) => void
  updateAantal: (productId: string, aantal: number) => void
  selecteer: (productId: string | null) => void
  leegmaken: () => void
  /** Vervang de bestelling exact (aantallen, kg, variaties) — voor geparkeerde bestellingen */
  laadItems: (items: CartItem[]) => void
  totaal: () => number
  wisselNaar: (medewerkerId: string | null) => void
}

export const useCartStore = create<CartStore>()(
  persist(
    (set, get) => ({
      items: [],
      geselecteerdId: null,
      eigenaarId: null,
      geparkeerd: {},
      bestelType: 'afhalen',

      zetBestelType: (bestelType) => set({ bestelType }),

      voegToe: (product, variatie, extras) => {
        set((state) => {
          const bestaand = state.items.find((i) => i.product.id === product.id)
          const items = bestaand
            ? state.items.map((i) => (i.product.id === product.id ? { ...i, aantal: i.aantal + 1 } : i))
            : [
                ...state.items,
                {
                  product,
                  aantal: 1,
                  geselecteerdeVariatie: variatie ?? undefined,
                  geselecteerdeExtras: extras ?? [],
                },
              ]
          return { items, geselecteerdId: product.id }
        })
      },

      verwijder: (productId) =>
        set((state) => ({
          items: state.items.filter((i) => i.product.id !== productId),
          geselecteerdId: state.geselecteerdId === productId ? null : state.geselecteerdId,
        })),

      updateAantal: (productId, aantal) => {
        if (!(aantal > 0)) { get().verwijder(productId); return }
        set((state) => ({
          items: state.items.map((i) => (i.product.id === productId ? { ...i, aantal } : i)),
        }))
      },

      selecteer: (productId) => set({ geselecteerdId: productId }),

      leegmaken: () => set({ items: [], geselecteerdId: null, bestelType: 'afhalen' }),

      laadItems: (items) => set({ items: items.map((i) => ({ ...i })), geselecteerdId: null, bestelType: 'afhalen' }),

      // product.prijs is de effectieve gecombineerde prijs (variatie.prijs + extras.meerprijs)
      // ingesteld door bouwVirtueelProduct in VariatieModal.
      totaal: () => get().items.reduce((sum, item) => sum + item.product.prijs * item.aantal, 0),

      wisselNaar: (medewerkerId) => {
        const { eigenaarId, items, geparkeerd } = get()
        if (medewerkerId === eigenaarId) return

        const nieuwGeparkeerd = { ...geparkeerd }
        // Huidige wagen parkeren bij zijn eigenaar
        if (eigenaarId) {
          if (items.length > 0) nieuwGeparkeerd[eigenaarId] = items
          else delete nieuwGeparkeerd[eigenaarId]
        }

        let nieuweItems: CartItem[] = []
        if (medewerkerId) {
          nieuweItems = nieuwGeparkeerd[medewerkerId] ?? []
          delete nieuwGeparkeerd[medewerkerId]
          // Wagen zonder eigenaar (bijv. van vóór deze functie) gaat naar wie hem oppakt
          if (!eigenaarId && items.length > 0 && nieuweItems.length === 0) nieuweItems = items
        } else if (!eigenaarId) {
          nieuweItems = items // geen eigenaar → geen eigenaar: niets kwijtraken
        }

        set({
          items: nieuweItems,
          geselecteerdId: null,
          bestelType: 'afhalen',
          eigenaarId: medewerkerId,
          geparkeerd: nieuwGeparkeerd,
        })
      },
    }),
    {
      name: 'pos-cart',
      version: 2,
      partialize: (state) => ({
        items: state.items,
        eigenaarId: state.eigenaarId,
        geparkeerd: state.geparkeerd,
      }),
      migrate: (oud) => {
        const o = (oud ?? {}) as { items?: CartItem[]; eigenaarId?: string | null; geparkeerd?: Record<string, CartItem[]> }
        return { items: o.items ?? [], eigenaarId: o.eigenaarId ?? null, geparkeerd: o.geparkeerd ?? {} } as never
      },
    },
  ),
)

// Volg de actieve medewerker: elke wissel (zijbalk, medewerkerscherm, uitloggen)
// parkeert/laadt automatisch de juiste winkelwagen.
// Niet in het klantenscherm-venster: dat leest alleen mee en mag de wagens niet herschikken.
const isKlantenscherm =
  window.location.pathname === '/customer-display' || window.location.hash === '#klantenscherm'
if (!isKlantenscherm) {
  useCartStore.getState().wisselNaar(usePersoneelStore.getState().activeMedewerkerId)
  usePersoneelStore.subscribe((state, vorige) => {
    if (state.activeMedewerkerId !== vorige.activeMedewerkerId) {
      useCartStore.getState().wisselNaar(state.activeMedewerkerId)
    }
  })
}
