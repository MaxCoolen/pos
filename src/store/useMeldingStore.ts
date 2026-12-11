import { create } from 'zustand'

export type MeldingSoort = 'fout' | 'succes' | 'info'

export interface Melding {
  id: number
  soort: MeldingSoort
  tekst: string
}

interface MeldingStore {
  meldingen: Melding[]
  toon: (tekst: string, soort?: MeldingSoort) => void
  sluit: (id: number) => void
}

let volgnummer = 0

export const useMeldingStore = create<MeldingStore>((set, get) => ({
  meldingen: [],
  toon: (tekst, soort = 'info') => {
    // Dezelfde melding niet stapelen
    if (get().meldingen.some((m) => m.tekst === tekst)) return
    const id = ++volgnummer
    set((s) => ({ meldingen: [...s.meldingen, { id, soort, tekst }].slice(-4) }))
    setTimeout(() => get().sluit(id), soort === 'fout' ? 8000 : 4000)
  },
  sluit: (id) => set((s) => ({ meldingen: s.meldingen.filter((m) => m.id !== id) })),
}))

/** Overal aan te roepen, ook buiten React */
export const toonMelding = (tekst: string, soort?: MeldingSoort) =>
  useMeldingStore.getState().toon(tekst, soort)
