import { useSyncExternalStore } from 'react'

/**
 * Telefoonformaat: smaller dan Tailwinds `md` (768 px). Daaronder wordt de
 * zijbalk een uitschuifmenu en krijgt de app een iOS-navigatiebalk.
 */
const QUERY = '(max-width: 767.98px)'

function abonneer(cb: () => void) {
  const mq = window.matchMedia(QUERY)
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}

export function useIsMobiel(): boolean {
  return useSyncExternalStore(abonneer, () => window.matchMedia(QUERY).matches, () => false)
}
