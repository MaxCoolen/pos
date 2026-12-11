import type { Page } from '../types'

/**
 * De app draait in één van twee modi:
 *
 *  - kassa   — in Electron op de foodtruck-laptop: verkopen, betalen, alles lokaal.
 *  - beheer  — in een gewone browser (telefoon/laptop, Vercel): rapportages,
 *              transacties en beheer op afstand. Geen kassa, geen betalingen.
 *
 * Om de kassa in een browser te testen: open de app één keer met `?kassa=1`
 * (terug naar beheer met `?kassa=0`).
 */

const SLEUTEL = 'pos-modus'

const param = new URLSearchParams(window.location.search).get('kassa')
if (param === '1') localStorage.setItem(SLEUTEL, 'kassa')
if (param === '0') localStorage.removeItem(SLEUTEL)

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const isElectron = Boolean((window as any).electronAPI?.isElectron)

export const IS_KASSA = isElectron || localStorage.getItem(SLEUTEL) === 'kassa'
export const IS_BEHEER = !IS_KASSA

/** Pagina's die in beheermodus (browser op afstand) beschikbaar zijn */
export const BEHEER_PAGINAS: Page[] = ['transacties', 'rapportages', 'productbeheer', 'instellingen']
