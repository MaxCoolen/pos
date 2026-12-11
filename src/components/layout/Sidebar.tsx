import { useEffect, useState } from 'react'
import {
  LayoutGrid, Package, BarChart3, Settings, PanelLeftClose, PanelLeftOpen,
  Power, Download, Bookmark, Minus, LogOut, CloudOff, ReceiptText,
} from 'lucide-react'
import { useAppStore } from '../../store/useAppStore'
import { useInstellingenStore } from '../../store/useInstellingenStore'
import { usePersoneelStore } from '../../store/usePersoneelStore'
import { useCartStore } from '../../store/useCartStore'
import { useTransactieStore } from '../../store/useTransactieStore'
import { useBewaardWinkelwagenStore } from '../../store/useBewaardWinkelwagenStore'
import { useAuthStore } from '../../store/useAuthStore'
import { minimaliseerApp } from '../../utils/schermBeheer'
import { IS_KASSA, BEHEER_PAGINAS } from '../../lib/modus'
import { useIsMobiel } from '../../hooks/useIsMobiel'
import { useVeegSluiten } from '../../hooks/useVeegSluiten'
import { Avatar, Merk } from '../ui'
import type { Page } from '../../types'

export const menuItems: { id: Page; label: string; icon: React.ElementType }[] = [
  { id: 'pos',           label: 'Kassa',                icon: LayoutGrid },
  { id: 'bewaard',       label: 'Geparkeerd',           icon: Bookmark },
  { id: 'transacties',   label: 'Transacties',          icon: ReceiptText },
  { id: 'productbeheer', label: 'Producten',            icon: Package },
  { id: 'rapportages',   label: 'Rapportages',          icon: BarChart3 },
  { id: 'instellingen',  label: 'Instellingen',         icon: Settings },
]

export function Sidebar() {
  const { huidigePagina: opgeslagenPagina, sidebarIngeklapt: ingeklapt, navigeerNaar, toggleSidebar } = useAppStore()
  const { bedrijfsnaam, logo } = useInstellingenStore()
  const { medewerkers, activeMedewerkerId, setActiveMedewerker } = usePersoneelStore()
  const actieveItems = useCartStore((s) => s.items)
  const geparkeerd = useCartStore((s) => s.geparkeerd)
  const pendingSyncCount = useTransactieStore((s) => s.pendingSyncCount)
  const aantalBewaard = useBewaardWinkelwagenStore((s) => s.bewaarden.length)
  const uitloggen = useAuthStore((s) => s.uitloggen)
  const mobiel = useIsMobiel()
  const menuOpen = useAppStore((s) => s.menuOpen)
  const setMenuOpen = useAppStore((s) => s.setMenuOpen)
  const veeg = useVeegSluiten({ as: 'x', richting: -1, actief: mobiel && menuOpen, onSluiten: () => setMenuOpen(false) })

  // Mobiel: Escape sluit het menu; naar desktopformaat gaan ook
  useEffect(() => {
    if (!mobiel) { if (menuOpen) setMenuOpen(false); return }
    if (!menuOpen) return
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false) }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [mobiel, menuOpen, setMenuOpen])

  const items = IS_KASSA ? menuItems : menuItems.filter((m) => BEHEER_PAGINAS.includes(m.id))
  const huidigePagina = IS_KASSA || BEHEER_PAGINAS.includes(opgeslagenPagina) ? opgeslagenPagina : 'rapportages'
  const wagenAantal = (id: string) => (id === activeMedewerkerId ? actieveItems : geparkeerd[id] ?? []).length

  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setInstallPrompt(e as BeforeInstallPromptEvent) }
    window.addEventListener('beforeinstallprompt', h)
    return () => window.removeEventListener('beforeinstallprompt', h)
  }, [])

  const [bevestigAf, setBevestigAf] = useState(false)
  useEffect(() => {
    if (!bevestigAf) return
    const t = setTimeout(() => setBevestigAf(false), 3000)
    return () => clearTimeout(t)
  }, [bevestigAf])

  // Op mobiel is het uitschuifmenu altijd volledig (met namen)
  const k = mobiel ? false : ingeklapt
  const itemCls = (actief: boolean) =>
    `press press-sm relative flex items-center gap-3 h-11 rounded-[12px] w-full ${k ? 'justify-center px-0' : 'px-3'} ${
      actief ? 'bg-[var(--accent)] text-white' : 'text-[var(--label)] hover:bg-[var(--fill-3)]'
    }`

  const aside = (
    <aside
      className={mobiel
        ? 'material fixed inset-y-0 left-0 z-50 flex flex-col overflow-hidden'
        : 'material flex flex-col shrink-0 py-4 overflow-hidden z-10'}
      style={mobiel ? {
        width: 'min(304px, 84vw)',
        paddingTop: 'calc(env(safe-area-inset-top) + 12px)',
        paddingBottom: 'calc(env(safe-area-inset-bottom) + 12px)',
        // Open: volgt tijdens het vegen de vinger; los: veert met de SwiftUI-veer
        transform: menuOpen ? `translateX(${veeg.verschuiving}px)` : 'translateX(-105%)',
        transition: veeg.sleept ? 'none' : 'transform var(--spring-snappy-duur) var(--spring-snappy)',
        boxShadow: menuOpen ? '0.5px 0 0 var(--separator), 12px 0 48px rgba(0,0,0,0.18)' : 'none',
        touchAction: 'pan-y',
      } : {
        width: k ? 76 : 236,
        transition: 'width var(--spring-snappy-duur) var(--spring-snappy)',
        boxShadow: '0.5px 0 0 var(--separator)',
      }}
      aria-hidden={mobiel && !menuOpen ? true : undefined}
      {...(mobiel ? veeg.handlers : {})}
    >
      {/* ── Merk ── */}
      <div className={`flex items-center gap-2.5 px-4 mb-5 ${k ? 'flex-col' : ''}`}>
        <Merk logo={logo} size={40} />
        {!k && (
          <div className="min-w-0 flex-1">
            <p className="t-headline text-[var(--label)] truncate">{bedrijfsnaam}</p>
            <p className="t-caption text-[var(--label-3)]">{IS_KASSA ? 'Kassa' : 'Beheer op afstand'}</p>
          </div>
        )}
        <button
          onClick={mobiel ? () => setMenuOpen(false) : toggleSidebar}
          aria-label={mobiel ? 'Menu sluiten' : k ? 'Menu uitklappen' : 'Menu inklappen'}
          title={mobiel ? 'Menu sluiten' : k ? 'Menu uitklappen' : 'Menu inklappen'}
          className="press w-9 h-9 rounded-[10px] grid place-items-center text-[var(--label-3)] hover:bg-[var(--fill-3)] shrink-0"
        >
          {k ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
        </button>
      </div>

      {/* ── Navigatie ── */}
      <nav className="flex flex-col gap-1 px-3" aria-label="Hoofdmenu">
        {items.map(({ id, label, icon: Icon }) => {
          const actief = huidigePagina === id
          const badge = id === 'bewaard' ? aantalBewaard : 0
          return (
            <button key={id} onClick={() => navigeerNaar(id)} title={k ? label : undefined} aria-current={actief ? 'page' : undefined} className={itemCls(actief)}>
              <Icon size={20} strokeWidth={actief ? 2.4 : 2} className="shrink-0" />
              {!k && <span className="t-callout font-semibold truncate">{label}</span>}
              {badge > 0 && (
                <span className={`${k ? 'absolute top-1 right-1.5' : 'ml-auto'} min-w-[22px] h-[22px] px-1.5 rounded-full grid place-items-center text-[12px] font-bold tabular-nums ${
                  actief ? 'bg-white/25 text-white' : 'bg-[var(--orange-tint)] text-[var(--orange)]'
                }`}>{badge}</span>
              )}
            </button>
          )
        })}
      </nav>

      {/* Onverstuurde verkopen: alleen zichtbaar als er iets wacht */}
      {IS_KASSA && pendingSyncCount > 0 && (
        <div className={`mx-3 mt-3 flex items-center gap-2 rounded-[12px] bg-[var(--orange-tint)] text-[var(--orange)] ${k ? 'justify-center h-11' : 'px-3 py-2.5'}`}
             title={`${pendingSyncCount} verkoop/verkopen wachten op internet`}>
          <CloudOff size={18} className="shrink-0" />
          {!k && <span className="t-footnote font-semibold leading-tight">{pendingSyncCount} {pendingSyncCount === 1 ? 'verkoop wacht' : 'verkopen wachten'} op internet</span>}
        </div>
      )}

      {installPrompt && (
        <div className="px-3 mt-2">
          <button onClick={() => { void installPrompt.prompt(); setInstallPrompt(null) }} className={itemCls(false)} title="App installeren">
            <Download size={20} className="shrink-0" />
            {!k && <span className="t-callout font-semibold">App installeren</span>}
          </button>
        </div>
      )}

      <div className="flex-1" />

      {/* ── Medewerkers (kassa) ── */}
      {IS_KASSA && medewerkers.length > 0 && (
        <div className="px-3 pt-3 mb-2" style={{ boxShadow: '0 -0.5px 0 var(--separator)' }}>
          {!k && <p className="t-overline px-1 mb-2">Medewerker</p>}
          <div className={`flex flex-col gap-0.5 ${k ? 'items-center' : ''}`}>
            {medewerkers.map((m) => {
              const actief = m.id === activeMedewerkerId
              const aantal = wagenAantal(m.id)
              return (
                <button
                  key={m.id}
                  onClick={() => setActiveMedewerker(actief ? null : m.id)}
                  title={k ? m.naam : undefined}
                  aria-pressed={actief}
                  className={`press press-sm flex items-center gap-2.5 rounded-[12px] ${k ? 'w-12 h-12 justify-center' : 'h-12 px-2 w-full'} ${actief ? 'bg-[var(--fill-2)]' : 'hover:bg-[var(--fill-3)]'}`}
                >
                  <span className="relative">
                    <span className="block rounded-full transition-shadow" style={{ boxShadow: actief ? `0 0 0 2px var(--surface), 0 0 0 4px ${m.kleur}` : 'none' }}>
                      <Avatar naam={m.naam} initialen={m.initialen} kleur={m.kleur} size={32} />
                    </span>
                    {aantal > 0 && (
                      <span key={aantal} className="anim-pop absolute -top-1.5 -right-2 min-w-[19px] h-[19px] px-1 rounded-full grid place-items-center bg-[var(--orange)] dark:bg-[#FF9F0A] text-white dark:text-black text-[11px] font-bold tabular-nums"
                        style={{ boxShadow: '0 0 0 2px var(--surface)' }} title={`${aantal} in bestelling`}>
                        {aantal}
                      </span>
                    )}
                  </span>
                  {!k && (
                    <span className={`t-subhead truncate ${actief ? 'font-semibold text-[var(--label)]' : 'text-[var(--label-2)]'}`}>
                      {m.naam.split(' ')[0]}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* ── Venster / afmelden ── */}
      <div className="px-3 pt-2 flex flex-col gap-0.5" style={{ boxShadow: '0 -0.5px 0 var(--separator)' }}>
        {IS_KASSA && (
          <button onClick={() => void minimaliseerApp()} className={`${itemCls(false)} !h-10 text-[var(--label-2)]`} title="Minimaliseren">
            <Minus size={18} className="shrink-0" />
            {!k && <span className="t-subhead">Minimaliseren</span>}
          </button>
        )}
        <button
          onClick={() => (bevestigAf ? (IS_KASSA ? window.close() : void uitloggen()) : setBevestigAf(true))}
          className={`press press-sm flex items-center gap-3 h-10 rounded-[12px] w-full ${k ? 'justify-center' : 'px-3'} ${
            bevestigAf ? 'bg-[var(--red-bright)] text-white' : 'text-[var(--label-2)] hover:bg-[var(--fill-3)]'
          }`}
          title={IS_KASSA ? 'Kassa afsluiten' : 'Uitloggen'}
        >
          {IS_KASSA ? <Power size={18} className="shrink-0" /> : <LogOut size={18} className="shrink-0" />}
          {!k && <span className="t-subhead font-medium">{bevestigAf ? 'Tik nogmaals' : IS_KASSA ? 'Afsluiten' : 'Uitloggen'}</span>}
        </button>
      </div>
    </aside>
  )

  if (!mobiel) return aside

  return (
    <>
      {/* Gedimde achtergrond: tik = sluiten. Wordt lichter terwijl je het menu wegveegt */}
      <div
        aria-hidden
        onClick={() => setMenuOpen(false)}
        className="fixed inset-0 z-40 bg-black/35 dark:bg-black/60"
        style={{
          opacity: menuOpen ? Math.max(0, 1 + veeg.verschuiving / 304) : 0,
          pointerEvents: menuOpen ? 'auto' : 'none',
          transition: veeg.sleept ? 'none' : 'opacity 320ms ease',
        }}
      />
      {aside}
    </>
  )
}
