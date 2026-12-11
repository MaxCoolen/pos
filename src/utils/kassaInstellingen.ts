/**
 * Apparaat-specifieke kassainstellingen opgeslagen in localStorage.
 * Elke kassa heeft zijn eigen waarden, onafhankelijk van de vestiging.
 */

const KASSA_TERMINAL_KEY = 'pos-kassa-terminal-id'
const KASSA_NAAM_KEY     = 'pos-kassa-naam'

export const TERMINAL_ID_RE = /^term_[A-Za-z0-9]{1,40}$/

export function getKassaTerminalId(): string {
  const id = localStorage.getItem(KASSA_TERMINAL_KEY) ?? ''
  if (id && !TERMINAL_ID_RE.test(id)) {
    // Ongeldige waarde (bijv. per ongeluk een API-sleutel geplakt): nooit
    // gebruiken en direct van het apparaat verwijderen.
    localStorage.removeItem(KASSA_TERMINAL_KEY)
    return ''
  }
  return id
}

export function setKassaTerminalId(id: string): void {
  if (id && !TERMINAL_ID_RE.test(id)) return
  if (id) localStorage.setItem(KASSA_TERMINAL_KEY, id)
  else localStorage.removeItem(KASSA_TERMINAL_KEY)
}

export function getKassaNaam(): string {
  return localStorage.getItem(KASSA_NAAM_KEY) ?? 'Kassa'
}

export function setKassaNaam(naam: string): void {
  localStorage.setItem(KASSA_NAAM_KEY, naam)
}
