/**
 * Bestelnummers per kassa: 1 t/m 999, daarna weer vanaf 1.
 * Lokaal (localStorage), zodat het ook zonder internet doortelt.
 */
const KEY = 'pos-bestelnummer'
const MAX = 999

export function volgendBestelnummer(): number {
  const vorige = Number.parseInt(localStorage.getItem(KEY) ?? '0', 10)
  const volgende = Number.isFinite(vorige) && vorige >= 0 && vorige < MAX ? vorige + 1 : 1
  try { localStorage.setItem(KEY, String(volgende)) } catch { /* opslag vol: nummer telt dan niet door */ }
  return volgende
}
