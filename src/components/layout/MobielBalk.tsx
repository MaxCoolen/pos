import { PanelLeft } from 'lucide-react'
import { useAppStore } from '../../store/useAppStore'

/**
 * Navigatiebalk voor telefoons, zoals in iOS:
 * - bovenaan de pagina is hij onzichtbaar en staat de grote titel in de pagina;
 * - zodra je scrollt krijgt hij het matglas-materiaal met haarlijn en schuift de
 *   kleine titel in beeld.
 * Links de knop voor het uitschuifmenu (de zijbalk).
 */
export function MobielBalk({ titel, gescrold }: { titel: string; gescrold: boolean }) {
  const menuOpen = useAppStore((s) => s.menuOpen)
  const setMenuOpen = useAppStore((s) => s.setMenuOpen)

  return (
    <header
      className={`shrink-0 relative z-30 ${gescrold ? 'material' : ''}`}
      style={{
        paddingTop: 'env(safe-area-inset-top)',
        background: gescrold ? undefined : 'var(--bg)',
        boxShadow: gescrold ? '0 0.5px 0 var(--separator)' : '0 0.5px 0 transparent',
        transition: 'box-shadow 200ms ease, background-color 200ms ease',
      }}
    >
      <div className="relative h-11 flex items-center px-1.5">
        <button
          type="button"
          onClick={() => setMenuOpen(!menuOpen)}
          aria-label="Menu"
          aria-expanded={menuOpen}
          className="press w-11 h-11 grid place-items-center rounded-full text-[var(--accent-text)]"
        >
          <PanelLeft size={23} strokeWidth={2} />
        </button>
        <p
          aria-hidden={!gescrold}
          className="absolute left-14 right-14 text-center t-headline text-[var(--label)] truncate pointer-events-none"
          style={{
            opacity: gescrold ? 1 : 0,
            transform: gescrold ? 'translateY(0)' : 'translateY(6px)',
            transition: 'opacity 200ms ease, transform var(--spring-snappy-duur) var(--spring-snappy)',
          }}
        >
          {titel}
        </p>
      </div>
    </header>
  )
}
