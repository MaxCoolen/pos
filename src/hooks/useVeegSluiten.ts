import { useRef, useState, type PointerEvent as RPointerEvent } from 'react'

/**
 * Wegvegen om te sluiten, zoals in iOS (uitschuifmenu naar links, sheet naar
 * beneden). Alleen voor aanraking/pen: met de muis gebeurt er niets.
 *
 * - Pas na ~8 px beweging wordt beslist of dit een veeg in de goede richting is;
 *   een tik op een knop of verticaal scrollen blijft dus gewoon werken.
 * - Tijdens het slepen volgt het element de vinger (`verschuiving`, in px);
 *   de verkeerde kant op geeft alleen een beetje mee (rubberband).
 * - Loslaten voorbij de drempel of met vaart → `onSluiten()`; anders veert het
 *   terug. Het element zelf zet de transitie aan zodra `sleept` false is.
 */
export function useVeegSluiten({
  as, richting, onSluiten, drempel = 90, actief = true, magStarten,
}: {
  as: 'x' | 'y'
  /** -1 = naar links/boven sluit, 1 = naar rechts/onder sluit */
  richting: 1 | -1
  onSluiten: () => void
  drempel?: number
  actief?: boolean
  magStarten?: (doel: HTMLElement) => boolean
}) {
  const [verschuiving, setVerschuiving] = useState(0)
  const [sleept, setSleept] = useState(false)
  const st = useRef<{
    id: number; x: number; y: number; beslist: boolean | null
    p: number; vorigeP: number; vorigeT: number; snelheid: number
  } | null>(null)

  function onPointerDown(e: RPointerEvent<HTMLElement>) {
    if (!actief || e.pointerType === 'mouse') return
    const doel = e.target as HTMLElement
    if (doel.closest('input, textarea, select, [contenteditable="true"]')) return
    if (magStarten && !magStarten(doel)) return
    st.current = { id: e.pointerId, x: e.clientX, y: e.clientY, beslist: null, p: 0, vorigeP: 0, vorigeT: e.timeStamp, snelheid: 0 }
  }

  function onPointerMove(e: RPointerEvent<HTMLElement>) {
    const s = st.current
    if (!s || s.id !== e.pointerId) return
    const dx = e.clientX - s.x
    const dy = e.clientY - s.y
    const langs = as === 'x' ? dx : dy
    const dwars = as === 'x' ? dy : dx
    if (s.beslist === null) {
      if (Math.abs(langs) < 8 && Math.abs(dwars) < 8) return
      s.beslist = Math.abs(langs) > Math.abs(dwars) && Math.sign(langs) === richting
      if (!s.beslist) { st.current = null; return }
      try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* vinger al los: geen probleem */ }
      setSleept(true)
    }
    const p = langs * richting
    const dt = Math.max(1, e.timeStamp - s.vorigeT)
    s.snelheid = (p - s.vorigeP) / dt
    s.vorigeP = p
    s.vorigeT = e.timeStamp
    s.p = p
    setVerschuiving((p > 0 ? p : p * 0.2) * richting)
  }

  function onPointerUp(e: RPointerEvent<HTMLElement>) {
    const s = st.current
    st.current = null
    if (!s || s.id !== e.pointerId || !s.beslist) return
    setSleept(false)
    setVerschuiving(0)
    if (s.p > drempel || (s.p > 24 && s.snelheid > 0.5)) onSluiten()
  }

  return {
    verschuiving,
    sleept,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp },
  }
}
