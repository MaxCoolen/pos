import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { CartItem } from '../types'
import { toonMelding } from './useMeldingStore'

// Geparkeerde bestellingen leven alleen op dit apparaat: geen netwerk nodig.

export interface BewaardWinkelwagen {
  id: string
  tijdstip: string
  items: CartItem[]
  medewerkerId: string | null
  medewerkerNaam: string | null
}

interface BewaardWinkelwagenStore {
  bewaarden: BewaardWinkelwagen[]
  /** false = niet bewaard (lijst vol); de bestelling blijft dan gewoon staan */
  bewaar: (items: CartItem[], medewerkerId: string | null, medewerkerNaam: string | null) => Promise<boolean>
  herstel: (id: string) => Promise<BewaardWinkelwagen | null>
  verwijder: (id: string) => Promise<void>
}

const MAX_BEWAARDEN = 30

export const useBewaardWinkelwagenStore = create<BewaardWinkelwagenStore>()(
  persist(
    (set, get) => ({
      bewaarden: [],

      bewaar: async (items, medewerkerId, medewerkerNaam) => {
        // Nooit stilletjes een oude bestelling weggooien om ruimte te maken
        if (get().bewaarden.length >= MAX_BEWAARDEN) {
          toonMelding(`Er staan al ${MAX_BEWAARDEN} bestellingen geparkeerd. Rond er eerst één af of verwijder er één.`, 'fout')
          return false
        }
        const nieuw: BewaardWinkelwagen = {
          id: crypto.randomUUID(),
          tijdstip: new Date().toISOString(),
          items,
          medewerkerId,
          medewerkerNaam,
        }
        set((state) => ({ bewaarden: [nieuw, ...state.bewaarden] }))
        return true
      },

      herstel: async (id) => {
        const gevonden = get().bewaarden.find((b) => b.id === id) ?? null
        if (gevonden) set((state) => ({ bewaarden: state.bewaarden.filter((b) => b.id !== id) }))
        return gevonden
      },

      verwijder: async (id) => {
        set((state) => ({ bewaarden: state.bewaarden.filter((b) => b.id !== id) }))
      },
    }),
    { name: 'pos-bewaarde-carts', version: 2, migrate: (oud) => oud as never },
  ),
)
