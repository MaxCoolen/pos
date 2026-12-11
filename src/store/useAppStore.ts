import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Page } from '../types'

interface AppStore {
  huidigePagina: Page
  sidebarIngeklapt: boolean
  /** Mobiel: zijbalk als uitschuifmenu open (niet bewaard) */
  menuOpen: boolean
  currentStoreId: string | null
  navigeerNaar: (pagina: Page) => void
  toggleSidebar: () => void
  setMenuOpen: (open: boolean) => void
  setCurrentStoreId: (id: string | null) => void
}

export const useAppStore = create<AppStore>()(
  persist(
    (set) => ({
      huidigePagina: 'pos',
      sidebarIngeklapt: true,
      menuOpen: false,
      currentStoreId: null,

      // Navigeren sluit op mobiel ook het uitschuifmenu
      navigeerNaar: (pagina) => set({ huidigePagina: pagina, menuOpen: false }),
      setMenuOpen: (open) => set({ menuOpen: open }),
      toggleSidebar: () =>
        set((state) => ({ sidebarIngeklapt: !state.sidebarIngeklapt })),
      setCurrentStoreId: (id) => set({ currentStoreId: id }),
    }),
    {
      name: 'pos-app',
      partialize: (s) => ({
        sidebarIngeklapt: s.sidebarIngeklapt,
        currentStoreId: s.currentStoreId,
      }),
    }
  )
)
