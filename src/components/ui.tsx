/**
 * Mercaro UI — gedeelde bouwstenen in Apple-stijl.
 * Alle interactie gebruikt de spring-curves uit index.css (.press, .anim-*).
 */
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useIsMobiel } from '../hooks/useIsMobiel'
import { useVeegSluiten } from '../hooks/useVeegSluiten'

export const fmtEuro = (n: number) =>
  n.toLocaleString('nl-NL', { style: 'currency', currency: 'EUR' })

// ─── Button ───────────────────────────────────────────────────────────────────

type Variant = 'primary' | 'success' | 'tinted' | 'gray' | 'plain' | 'destructive' | 'destructive-tinted'
type Size = 'sm' | 'md' | 'lg' | 'xl'

const VARIANT: Record<Variant, string> = {
  primary:              'bg-[var(--accent)] text-white hover:brightness-110 disabled:bg-[var(--fill-2)] disabled:text-[var(--label-4)]',
  success:              'bg-[var(--green)] text-white hover:brightness-110 dark:text-black disabled:bg-[var(--fill-2)] disabled:text-[var(--label-4)]',
  tinted:               'bg-[var(--accent-tint)] text-[var(--accent-text)] hover:bg-[var(--accent-tint-2)] disabled:opacity-40',
  gray:                 'bg-[var(--fill-2)] text-[var(--label)] hover:bg-[var(--fill)] disabled:opacity-40',
  plain:                'text-[var(--accent-text)] hover:bg-[var(--fill-3)] disabled:opacity-40',
  destructive:          'bg-[var(--red-bright)] text-white hover:brightness-110 disabled:opacity-40',
  'destructive-tinted': 'bg-[var(--red-tint)] text-[var(--red)] hover:brightness-95 disabled:opacity-40',
}

const SIZE: Record<Size, string> = {
  sm: 'h-9 px-3.5 text-[14px] rounded-[10px] gap-1.5',
  md: 'h-11 px-4 text-[15px] rounded-[12px] gap-2',
  lg: 'h-14 px-5 text-[17px] rounded-[14px] gap-2',
  xl: 'h-[68px] px-6 text-[20px] rounded-[18px] gap-3',
}

export function Button({
  variant = 'gray', size = 'md', full, className = '', children, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; full?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      className={`press inline-flex items-center justify-center font-semibold select-none disabled:cursor-not-allowed ${VARIANT[variant]} ${SIZE[size]} ${full ? 'w-full' : ''} ${className}`}
    >
      {children}
    </button>
  )
}

export function IconButton({
  label, className = '', children, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={`press w-9 h-9 rounded-full grid place-items-center bg-[var(--fill-2)] text-[var(--label-2)] hover:bg-[var(--fill)] ${className}`}
    >
      {children}
    </button>
  )
}

// ─── Sheet (modal) ────────────────────────────────────────────────────────────

export function Sheet({
  open = true, onClose, children, width = 440, dismissable = true, label,
}: {
  open?: boolean
  onClose?: () => void
  children: ReactNode
  width?: number
  /** false = klik naast de sheet en Escape sluiten niet (bijv. tijdens pinnen) */
  dismissable?: boolean
  label?: string
}) {
  useEffect(() => {
    if (!open || !dismissable || !onClose) return
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [open, dismissable, onClose])

  // Telefoon: onderaan uitschuivende sheet met greep; omlaag vegen sluit hem
  // (alleen als hij gesloten mag worden). Bij sluiten schuift hij eerst weg.
  const mobiel = useIsMobiel()
  const [weg, setWeg] = useState(false)
  const wegTimer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(wegTimer.current), [])
  useEffect(() => { if (open) setWeg(false) }, [open])
  const veeg = useVeegSluiten({
    as: 'y',
    richting: 1,
    drempel: 110,
    actief: mobiel && open,
    // Alleen vanaf de greep of de kop: de inhoud zelf moet gewoon kunnen scrollen
    magStarten: (doel) => Boolean(doel.closest('[data-sheet-greep]')),
    onSluiten: () => {
      if (!dismissable || !onClose) return
      setWeg(true)
      wegTimer.current = setTimeout(onClose, 260)
    },
  })

  if (!open) return null
  const verschuiving = weg ? '100%' : `${dismissable ? veeg.verschuiving : veeg.verschuiving * 0.25}px`
  // Via een portal in <body>: staat de sheet binnen een element met transform
  // (bijv. een anim-rise-pagina), dan zou `fixed` anders relatief aan dát element
  // worden en valt de sheet half buiten beeld.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-6" role="dialog" aria-modal="true" aria-label={label}>
      <div
        className="anim-backdrop absolute inset-0 bg-black/35 dark:bg-black/60"
        style={{
          opacity: weg ? 0 : Math.max(0.25, 1 - Math.max(0, veeg.verschuiving) / 500),
          transition: veeg.sleept ? 'none' : 'opacity 260ms ease',
        }}
        onClick={dismissable ? onClose : undefined}
      />
      <div
        className="anim-sheet relative w-full max-h-[94dvh] flex flex-col [&>*]:min-h-0 max-sm:max-h-[calc(100dvh-env(safe-area-inset-top)-12px)]"
        style={{ maxWidth: width }}
        {...(mobiel ? veeg.handlers : {})}
      >
        {/* De binnenste laag is de sheet zelf en beweegt mee met de vinger; de
            buitenste houdt de binnenkomst-animatie (een animatie met fill-mode
            overschrijft anders de transform van het vegen) */}
        <div
          className="flex flex-col min-h-0 flex-1 overflow-hidden rounded-t-[28px] sm:rounded-[28px] [&>*]:min-h-0 max-sm:pb-[env(safe-area-inset-bottom)]"
          style={{
            background: 'var(--surface)',
            boxShadow: 'var(--shadow-sheet)',
            ...(mobiel ? {
              transform: `translateY(${verschuiving})`,
              transition: veeg.sleept ? 'none' : 'transform var(--spring-snappy-duur) var(--spring-snappy)',
            } : {}),
          }}
        >
          {mobiel && (
            <div data-sheet-greep className="shrink-0 flex justify-center pt-2 -mb-1" style={{ touchAction: 'none' }} aria-hidden>
              <span className="w-9 h-[5px] rounded-full bg-[var(--fill)]" />
            </div>
          )}
          {children}
        </div>
      </div>
    </div>,
    document.body,
  )
}

export function SheetHeader({
  title, subtitle, onClose, leading, trailing,
}: { title: ReactNode; subtitle?: ReactNode; onClose?: () => void; leading?: ReactNode; trailing?: ReactNode }) {
  return (
    <div data-sheet-greep className="flex items-start gap-3 px-5 sm:px-6 pt-4 sm:pt-6 pb-4 shrink-0" style={{ touchAction: 'pan-x' }}>
      {leading}
      <div className="flex-1 min-w-0">
        <h2 className="t-title2 text-[var(--label)] truncate">{title}</h2>
        {subtitle && <p className="t-subhead text-[var(--label-3)] mt-0.5">{subtitle}</p>}
      </div>
      {trailing}
      {onClose && (
        <IconButton label="Sluiten" onClick={onClose}>
          <X size={17} strokeWidth={2.4} />
        </IconButton>
      )}
    </div>
  )
}

// ─── Segmented control ────────────────────────────────────────────────────────

export function Segmented<T extends string>({
  value, onChange, options, size = 'md',
}: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; size?: 'md' | 'lg' }) {
  const gevonden = options.findIndex((o) => o.value === value)
  const idx = Math.max(0, gevonden)
  const h = size === 'lg' ? 'h-11' : 'h-9'
  return (
    <div className={`relative grid p-[3px] rounded-[11px] bg-[var(--fill-2)] ${h}`} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      <span
        aria-hidden
        className="absolute top-[3px] bottom-[3px] left-[3px] rounded-[8px] bg-[var(--surface)] dark:bg-[#636366]"
        style={{
          width: `calc((100% - 6px) / ${options.length})`,
          transform: `translateX(${idx * 100}%)`,
          opacity: gevonden < 0 ? 0 : 1,
          transition: `transform var(--spring-snappy-duur) var(--spring-snappy), opacity 150ms ease`,
          boxShadow: '0 3px 8px rgba(0,0,0,0.12), 0 3px 1px rgba(0,0,0,0.04)',
        }}
      />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`relative z-[1] px-3 text-[14px] font-semibold rounded-[8px] transition-colors ${o.value === value ? 'text-[var(--label)]' : 'text-[var(--label-2)]'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

// ─── Toggle (iOS switch) ──────────────────────────────────────────────────────

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className="relative w-[51px] h-[31px] rounded-full shrink-0 transition-colors duration-200"
      style={{ background: on ? 'var(--green-bright)' : 'var(--fill)' }}
    >
      <span
        className="absolute top-[2px] left-[2px] w-[27px] h-[27px] rounded-full bg-white"
        style={{
          transform: on ? 'translateX(20px)' : 'none',
          transition: 'transform var(--spring-bouncy-duur) var(--spring-bouncy)',
          boxShadow: '0 3px 8px rgba(0,0,0,0.15), 0 3px 1px rgba(0,0,0,0.06)',
        }}
      />
    </button>
  )
}

// ─── Inset grouped list (Instellingen-stijl) ──────────────────────────────────

export function Section({ title, footer, children, className = '' }: { title?: ReactNode; footer?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={className}>
      {title && <h3 className="t-overline px-4 mb-2">{title}</h3>}
      <div className="card overflow-hidden divide-y divide-[var(--separator)]">{children}</div>
      {footer && <p className="t-footnote text-[var(--label-3)] px-4 mt-2">{footer}</p>}
    </section>
  )
}

export function Row({ label, detail, children, onClick }: { label: ReactNode; detail?: ReactNode; children?: ReactNode; onClick?: () => void }) {
  const inner = (
    <>
      <div className="flex-1 min-w-0">
        <p className="t-callout text-[var(--label)]">{label}</p>
        {detail && <p className="t-footnote text-[var(--label-3)] mt-0.5">{detail}</p>}
      </div>
      {children && <div className="shrink-0 flex items-center gap-2">{children}</div>}
    </>
  )
  return onClick ? (
    <button type="button" onClick={onClick} className="w-full flex items-center gap-4 px-4 min-h-[54px] py-2.5 text-left hover:bg-[var(--fill-3)] transition-colors">{inner}</button>
  ) : (
    <div className="flex items-center gap-4 px-4 min-h-[54px] py-2.5">{inner}</div>
  )
}

// ─── Velden ───────────────────────────────────────────────────────────────────

export function TextField({ className = '', ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...rest}
      className={`h-11 px-3.5 rounded-[12px] bg-[var(--fill-3)] text-[var(--label)] placeholder:text-[var(--label-4)] t-callout outline-none border border-transparent focus:border-[var(--accent)] focus:bg-[var(--surface)] transition-colors ${className}`}
    />
  )
}

// ─── Overig ───────────────────────────────────────────────────────────────────

export function Badge({ children, tone = 'gray' }: { children: ReactNode; tone?: 'gray' | 'accent' | 'green' | 'red' | 'orange' }) {
  const s = {
    gray:   'bg-[var(--fill-2)] text-[var(--label-2)]',
    accent: 'bg-[var(--accent-tint)] text-[var(--accent-text)]',
    green:  'bg-[var(--green-tint)] text-[var(--green)]',
    red:    'bg-[var(--red-tint)] text-[var(--red)]',
    orange: 'bg-[var(--orange-tint)] text-[var(--orange)]',
  }[tone]
  return <span className={`inline-flex items-center gap-1 h-6 px-2 rounded-full text-[12px] font-semibold ${s}`}>{children}</span>
}

export function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="anim-rise flex flex-col items-center justify-center text-center py-14 px-6">
      <div className="w-16 h-16 rounded-[20px] grid place-items-center bg-[var(--fill-3)] text-[var(--label-3)] mb-4">{icon}</div>
      <p className="t-headline text-[var(--label)]">{title}</p>
      {text && <p className="t-subhead text-[var(--label-3)] mt-1 max-w-xs">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

/** Paginakop in macOS/iPadOS-stijl */
export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 mb-5 md:mb-7">
      <div className="min-w-0">
        <h1 className="t-largetitle text-[var(--label)]">{title}</h1>
        {subtitle && <div className="t-subhead text-[var(--label-3)] mt-1">{subtitle}</div>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  )
}

/** Merkteken: eigen logo uit Instellingen, anders het Mercaro-teken */
export function Merk({ logo, size = 40 }: { logo?: string | null; size?: number }) {
  return (
    <div
      className="grid place-items-center shrink-0 overflow-hidden bg-[var(--surface)]"
      style={{ width: size, height: size, borderRadius: size * 0.3, boxShadow: 'var(--shadow-card)' }}
    >
      {logo
        ? <img src={logo} alt="" className="w-full h-full object-contain p-[12%]" />
        : (
          <svg width={size * 0.55} height={size * 0.42} viewBox="0 0 130 100" aria-hidden>
            <polygon points="0,0 47,0 47,18 64,62 30,100 0,100" fill="var(--accent)" />
            <polygon points="47,0 82,0 82,18 64,62 47,18" fill="#5AC8FA" />
            <polygon points="82,0 130,0 130,100 96,100 64,62 82,18" fill="var(--accent)" />
          </svg>
        )}
    </div>
  )
}

/** Avatar met initialen in de medewerkerkleur */
export function Avatar({ naam, initialen, kleur, size = 36 }: { naam: string; initialen: string; kleur: string; size?: number }) {
  return (
    <span
      aria-label={naam}
      className="shrink-0 rounded-full grid place-items-center text-white font-semibold select-none"
      style={{
        width: size, height: size, fontSize: Math.round(size * 0.38),
        background: `linear-gradient(180deg, color-mix(in srgb, ${kleur} 82%, white), ${kleur})`,
      }}
    >
      {initialen}
    </span>
  )
}
