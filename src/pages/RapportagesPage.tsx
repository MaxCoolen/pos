import { useEffect, useMemo, useState } from 'react'
import {
  Download, FileText, Printer, RotateCcw, Receipt, Banknote, CreditCard, Gift,
  ChevronRight, Wifi, WifiOff, Loader2, Trophy, ChefHat, X,
} from 'lucide-react'
import {
  useTransactieStore, startVanDag, eindVanDag, startVanWeek, startVanMaand,
} from '../store/useTransactieStore'
import { usePersoneelStore } from '../store/usePersoneelStore'
import { useAppStore } from '../store/useAppStore'
import { useCategorieStore } from '../store/useCategorieStore'
import { useProductStore } from '../store/useProductStore'
import { toonMelding } from '../store/useMeldingStore'
import { BonView } from '../components/BonView'
import { IS_KASSA } from '../lib/modus'
import { kanPrinten, printKeukenbon, printKlantbon } from '../lib/printer'
import {
  Avatar, Badge, Button, EmptyState, PageHeader, Segmented, Sheet, SheetHeader, fmtEuro,
} from '../components/ui'
import type { Transactie, BonData } from '../types'

// ─── helpers ──────────────────────────────────────────────────────────────────

/** Lokale datum als yyyy-mm-dd (niet toISOString: dat is UTC en geeft 's nachts de vorige dag) */
function naarInvoer(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
function vanInvoer(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y!, m! - 1, d!)
}
const tijd = (iso: string) => new Date(iso).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })
const datumLang = (d: Date) => d.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })
const datumKort = (d: Date) => d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })
const euroRond = (n: number) => n.toLocaleString('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
}

function naarBon(t: Transactie): BonData {
  return {
    transactieId: t.id,
    tijdstip: t.tijdstip,
    regels: t.regels,
    kortingRegels: [],
    totaalVoorKorting: t.totaal,
    totaalNaKorting: t.totaal,
    btw: t.btw,
    betaalmethode: t.betaalmethode ?? 'contant',
    betaaldCents: t.betaaldCents,
    wisselgeldCents: t.wisselgeldCents,
    medewerker: t.medewerker,
    bestelnummer: t.bestelnummer,
    bestelType: t.bestelType,
    contantCents: t.contantCents,
    pinCents: t.pinCents,
  }
}

const getal = (n: number, dec = 0) => n.toLocaleString('nl-NL', { maximumFractionDigits: dec, minimumFractionDigits: 0 })
/** Aantal netjes: kg met twee decimalen, stuks als heel getal */
const fmtAantal = (n: number, isKg: boolean) => (isKg ? `${getal(n, 2)} kg` : `${getal(n, 0)}×`)

/** Weekdag maandag = 0 … zondag = 6 */
const weekdag = (d: Date) => (d.getDay() + 6) % 7
const WEEKDAGEN = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo']

const METHODE: Record<string, { label: string; icon: typeof Banknote; tone: 'green' | 'accent' | 'orange' | 'gray' }> = {
  contant:   { label: 'Contant',   icon: Banknote,   tone: 'green' },
  pin:       { label: 'Pin',       icon: CreditCard, tone: 'accent' },
  cadeaubon: { label: 'Cadeaubon', icon: Gift,       tone: 'orange' },
  gesplitst: { label: 'Gesplitst', icon: CreditCard, tone: 'gray' },
}

type Snelkeuze = 'vandaag' | 'gisteren' | 'week' | 'maand' | 'eigen'

// ─── kerncijfers ──────────────────────────────────────────────────────────────

function Kerncijfer({ label, waarde, sub, groot }: { label: string; waarde: string; sub?: string; groot?: boolean }) {
  return (
    <div className="card p-5 h-full flex flex-col justify-between min-h-[118px]">
      <p className="t-overline">{label}</p>
      <div>
        <p className={`tabular-nums font-bold tracking-[-0.03em] text-[var(--label)] ${groot ? 'text-[40px] leading-[46px]' : 'text-[28px] leading-[34px]'}`}>{waarde}</p>
        {sub && <p className="t-footnote text-[var(--label-3)] mt-0.5">{sub}</p>}
      </div>
    </div>
  )
}

// ─── staafdiagram omzet (per uur of per dag) ─────────────────────────────────

interface Staaf { label: string; tip: string; waarde: number; aantal: number; stuks: number; nadruk?: boolean }
type Maat = 'omzet' | 'stuks'

function OmzetDiagram({
  titel, staven, maat, eenheidKg, kop,
}: {
  titel: string
  staven: Staaf[]
  maat: Maat
  /** Gekozen product wordt per kg verkocht */
  eenheidKg?: boolean
  kop?: React.ReactNode
}) {
  const [hover, setHover] = useState<number | null>(null)
  const waarde = (s: Staaf) => (maat === 'omzet' ? s.waarde : s.stuks)
  const max = Math.max(...staven.map(waarde), 0)
  // Nette as: afronden naar boven op een rond getal
  const stap = max <= 0 ? 10 : Math.pow(10, Math.floor(Math.log10(max)))
  const top = max <= 0 ? (maat === 'omzet' ? 10 : 4) : Math.ceil(max / stap) * stap
  const H = 180
  const labelElke = staven.length > 16 ? Math.ceil(staven.length / 12) : 1
  const h = hover != null ? staven[hover] : null
  const asLabel = (v: number) => (maat === 'omzet' ? euroRond(v) : getal(v, eenheidKg ? 1 : 0))
  const waardeTekst = (s: Staaf) =>
    maat === 'omzet' ? `${fmtEuro(s.waarde)} · ${s.aantal} verkopen` : eenheidKg ? `${getal(s.stuks, 2)} kg` : `${getal(s.stuks)} stuks`

  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-center justify-between mb-5 gap-3">
        <p className="t-headline text-[var(--label)]">{titel}</p>
        {kop}
      </div>
      <p className="t-footnote text-[var(--label-3)] tabular-nums h-[18px] -mt-3 mb-3">
        {h
          ? <><span className="text-[var(--label)] font-semibold">{h.tip}</span> · {waardeTekst(h)}</>
          : `Hoogste: ${maat === 'omzet' ? fmtEuro(max) : eenheidKg ? `${getal(max, 2)} kg` : `${getal(max)} stuks`}`}
      </p>
      <div className="relative" style={{ height: H + 24 }}>
        {/* Rasterlijnen: recessief */}
        {[0, 0.5, 1].map((f) => (
          <div key={f} className="absolute left-0 right-0 flex items-center gap-2" style={{ top: (1 - f) * H }}>
            <span className="t-caption text-[var(--label-4)] tabular-nums w-12 text-right -translate-y-1/2">{asLabel(top * f)}</span>
            <span className="flex-1 border-t border-[var(--separator)]" />
          </div>
        ))}
        <div className="absolute left-14 right-0 top-0 flex items-end" style={{ height: H, gap: 2 }} onMouseLeave={() => setHover(null)}>
          {staven.map((s, i) => {
            const v = waarde(s)
            const hoogte = v > 0 ? Math.max(3, (v / top) * H) : 0
            return (
              <div
                key={i}
                className="flex-1 h-full flex items-end cursor-default"
                onMouseEnter={() => setHover(i)}
                onTouchStart={() => setHover(i)}
              >
                <div
                  className="w-full rounded-t-[4px] origin-bottom"
                  style={{
                    height: hoogte,
                    background: 'var(--accent)',
                    opacity: hover == null || hover === i ? (s.nadruk || hover === i ? 1 : 0.72) : 0.35,
                    transition: 'opacity 160ms ease, height var(--spring-smooth-duur) var(--spring-smooth)',
                  }}
                />
              </div>
            )
          })}
        </div>
        <div className="absolute left-14 right-0 flex" style={{ top: H + 6, gap: 2 }}>
          {staven.map((s, i) => (
            <span key={i} className={`flex-1 text-center t-caption tabular-nums truncate ${hover === i ? 'text-[var(--label)]' : 'text-[var(--label-3)]'}`}>
              {i % labelElke === 0 ? s.label : ''}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

// ─── ranglijsten (categorie / medewerker) ─────────────────────────────────────

function Ranglijst({ titel, rijen, leeg }: { titel: string; rijen: { naam: string; waarde: number; sub: string; voor?: React.ReactNode }[]; leeg: string }) {
  const max = Math.max(...rijen.map((r) => r.waarde), 0)
  return (
    <div className="card p-5">
      <p className="t-headline text-[var(--label)] mb-4">{titel}</p>
      {rijen.length === 0 ? (
        <p className="t-subhead text-[var(--label-3)] py-6 text-center">{leeg}</p>
      ) : (
        <ul className="space-y-3.5">
          {rijen.map((r) => (
            <li key={r.naam} className="flex items-center gap-3">
              {r.voor}
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="t-subhead font-medium text-[var(--label)] truncate">{r.naam}</span>
                  <span className="t-subhead font-semibold tabular-nums text-[var(--label)]">{fmtEuro(r.waarde)}</span>
                </div>
                <div className="flex items-center gap-3 mt-1.5">
                  <div className="flex-1 h-[6px] rounded-full bg-[var(--fill-3)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--accent)]"
                      style={{ width: `${max > 0 ? Math.max(0, (r.waarde / max) * 100) : 0}%`, transition: 'width var(--spring-smooth-duur) var(--spring-smooth)' }}
                    />
                  </div>
                  <span className="t-caption text-[var(--label-3)] tabular-nums w-20 text-right">{r.sub}</span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ─── productresultaten ───────────────────────────────────────────────────────

interface ProductStat {
  naam: string
  categorie: string
  /** Netto verkocht (terugboekingen eraf): stuks, of kg bij kg-producten */
  aantal: number
  omzet: number
  isKg: boolean
  /** In hoeveel verkopen het product zat */
  bonnen: number
}

function TopProducten({
  stats, kleurVan, gekozen, onKies,
}: {
  stats: ProductStat[]
  kleurVan: (categorie: string) => string
  gekozen: string | null
  onKies: (naam: string | null) => void
}) {
  const [sorteer, setSorteer] = useState<'aantal' | 'omzet'>('aantal')
  const [categorie, setCategorie] = useState<string>('')
  const [alles, setAlles] = useState(false)
  const LIMIET = 10

  const categorieen = useMemo(() => [...new Set(stats.map((s) => s.categorie))].sort((a, b) => a.localeCompare(b, 'nl')), [stats])
  const lijst = useMemo(() => {
    const f = categorie ? stats.filter((s) => s.categorie === categorie) : stats
    // Kg-producten op aantal sorteren is appels met peren: die vallen dan terug op omzet
    return [...f].sort((a, b) =>
      sorteer === 'omzet' || a.isKg !== b.isKg ? b.omzet - a.omzet : b.aantal - a.aantal)
  }, [stats, sorteer, categorie])
  const zichtbaar = alles ? lijst : lijst.slice(0, LIMIET)
  const max = Math.max(...lijst.map((s) => (sorteer === 'omzet' ? s.omzet : s.isKg ? 0 : s.aantal)), 0)
  const totaalOmzet = lijst.reduce((s, x) => s + x.omzet, 0)

  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <p className="t-headline text-[var(--label)]">Topproducten</p>
        <div className="w-[200px]">
          <Segmented value={sorteer} onChange={setSorteer} options={[{ value: 'aantal', label: 'Aantal' }, { value: 'omzet', label: 'Omzet' }]} />
        </div>
      </div>

      {categorieen.length > 1 && (
        <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-1 px-1 pb-4">
          {['', ...categorieen].map((c) => {
            const actief = categorie === c
            return (
              <button
                key={c || 'alle'}
                type="button"
                onClick={() => setCategorie(c)}
                className={`press shrink-0 h-8 px-3 rounded-full inline-flex items-center gap-1.5 t-footnote font-semibold ${actief ? 'bg-[var(--label)] text-[var(--surface)]' : 'bg-[var(--fill-2)] text-[var(--label)]'}`}
              >
                {c && <span className="w-2 h-2 rounded-full" style={{ background: kleurVan(c) }} />}
                {c || 'Alle'}
              </button>
            )
          })}
        </div>
      )}

      {lijst.length === 0 ? (
        <p className="t-subhead text-[var(--label-3)] py-6 text-center">Nog geen producten verkocht</p>
      ) : (
        <ol className="space-y-1">
          {zichtbaar.map((s, i) => {
            const balk = sorteer === 'omzet' ? s.omzet : s.isKg ? 0 : s.aantal
            const isGekozen = gekozen === s.naam
            return (
              <li key={s.naam}>
                <button
                  type="button"
                  onClick={() => onKies(isGekozen ? null : s.naam)}
                  aria-pressed={isGekozen}
                  className={`w-full flex items-center gap-3 rounded-[12px] px-2 py-2 text-left transition-colors ${isGekozen ? 'bg-[var(--accent-tint)]' : 'hover:bg-[var(--fill-3)]'}`}
                >
                  <span className="w-6 text-right t-footnote font-semibold tabular-nums text-[var(--label-3)]">{i + 1}</span>
                  <span className="flex-1 min-w-0">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="t-subhead font-medium text-[var(--label)] truncate inline-flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: kleurVan(s.categorie) }} />
                        {s.naam}
                      </span>
                      <span className="t-subhead font-semibold tabular-nums text-[var(--label)] shrink-0">
                        {sorteer === 'omzet' ? fmtEuro(s.omzet) : fmtAantal(s.aantal, s.isKg)}
                      </span>
                    </span>
                    <span className="flex items-center gap-3 mt-1.5">
                      <span className="flex-1 h-[6px] rounded-full bg-[var(--fill-3)] overflow-hidden">
                        <span
                          className="block h-full rounded-full bg-[var(--accent)]"
                          style={{ width: `${max > 0 && balk > 0 ? (balk / max) * 100 : 0}%`, transition: 'width var(--spring-smooth-duur) var(--spring-smooth)' }}
                        />
                      </span>
                      <span className="t-caption text-[var(--label-3)] tabular-nums w-[150px] text-right truncate">
                        {sorteer === 'omzet' ? fmtAantal(s.aantal, s.isKg) : fmtEuro(s.omzet)}
                        {totaalOmzet > 0 ? ` · ${getal((s.omzet / totaalOmzet) * 100)}%` : ''}
                      </span>
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      )}

      <div className="flex items-center justify-between gap-3 mt-3 px-2">
        <p className="t-caption text-[var(--label-3)]">Tik op een product om het in de grafiek te zien.</p>
        {lijst.length > LIMIET && (
          <Button size="sm" variant="plain" onClick={() => setAlles(!alles)}>
            {alles ? 'Minder tonen' : `Alle ${lijst.length} tonen`}
          </Button>
        )}
      </div>
    </div>
  )
}

interface DagRij { datum: Date; verkopen: number; stuks: number; omzet: number; top: string | null }

function ProductenPerDag({ dagen }: { dagen: DagRij[] }) {
  const max = Math.max(...dagen.map((d) => d.stuks), 0)
  return (
    <div className="card p-5">
      <p className="t-headline text-[var(--label)] mb-4">Producten per dag</p>
      <div className="overflow-x-auto -mx-1">
        <table className="w-full min-w-[560px] tabular-nums">
          <thead>
            <tr className="t-caption text-[var(--label-3)] text-left">
              <th className="font-semibold uppercase tracking-[0.04em] px-1 pb-2">Dag</th>
              <th className="font-semibold uppercase tracking-[0.04em] px-1 pb-2 w-[34%]">Producten</th>
              <th className="font-semibold uppercase tracking-[0.04em] px-1 pb-2 text-right">Verkopen</th>
              <th className="font-semibold uppercase tracking-[0.04em] px-1 pb-2 text-right">Omzet</th>
              <th className="font-semibold uppercase tracking-[0.04em] px-1 pb-2 pl-4">Best verkocht</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--separator)]">
            {dagen.map((d) => (
              <tr key={d.datum.toDateString()} className="t-subhead">
                <td className="px-1 py-2.5 text-[var(--label)] capitalize whitespace-nowrap">
                  {d.datum.toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' })}
                </td>
                <td className="px-1 py-2.5">
                  <span className="flex items-center gap-2.5">
                    <span className="font-semibold text-[var(--label)] w-10 text-right">{getal(d.stuks)}</span>
                    <span className="flex-1 h-[6px] rounded-full bg-[var(--fill-3)] overflow-hidden">
                      <span className="block h-full rounded-full bg-[var(--accent)]" style={{ width: `${max > 0 ? (Math.max(0, d.stuks) / max) * 100 : 0}%` }} />
                    </span>
                  </span>
                </td>
                <td className="px-1 py-2.5 text-right text-[var(--label-2)]">{d.verkopen}</td>
                <td className="px-1 py-2.5 text-right font-semibold text-[var(--label)]">{fmtEuro(d.omzet)}</td>
                <td className="px-1 py-2.5 pl-4 text-[var(--label-2)] truncate max-w-[180px]">{d.top ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** Drukte: aantal verkopen per weekdag × uur (één kleurtoon, lichter = rustiger) */
function DrukteKaart({ raster, uren }: { raster: number[][]; uren: number[] }) {
  const [hover, setHover] = useState<{ d: number; u: number } | null>(null)
  const max = Math.max(...raster.flat(), 0)
  const STAPPEN = [0.14, 0.32, 0.52, 0.74, 1]
  const kleur = (n: number) => {
    if (n <= 0 || max <= 0) return 'var(--fill-3)'
    const stap = STAPPEN[Math.min(STAPPEN.length - 1, Math.floor((n / max) * STAPPEN.length - 1e-9))]!
    return `color-mix(in srgb, var(--accent) ${Math.round(stap * 100)}%, var(--surface))`
  }
  const h = hover ? raster[hover.d]?.[hover.u] ?? 0 : null

  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-3 mb-4">
        <p className="t-headline text-[var(--label)]">Drukte per weekdag en uur</p>
        <p className="t-footnote text-[var(--label-3)] tabular-nums h-[18px]">
          {hover && h != null
            ? <><span className="text-[var(--label)] font-semibold capitalize">{WEEKDAGEN[hover.d]} {uren[hover.u]}:00–{uren[hover.u]! + 1}:00</span> · {h} verkopen</>
            : 'Aantal verkopen in de gekozen periode'}
        </p>
      </div>
      <div className="overflow-x-auto -mx-1 px-1">
        <div
          className="grid gap-[3px] min-w-[420px]"
          style={{ gridTemplateColumns: `28px repeat(${uren.length}, minmax(18px, 1fr))` }}
          onMouseLeave={() => setHover(null)}
        >
          <span />
          {uren.map((u) => <span key={u} className="t-caption text-[var(--label-3)] tabular-nums text-center">{u}</span>)}
          {WEEKDAGEN.map((dag, d) => (
            <div key={dag} className="contents">
              <span className="t-caption text-[var(--label-3)] self-center capitalize">{dag}</span>
              {uren.map((u, ui) => {
                const n = raster[d]?.[ui] ?? 0
                const actief = hover?.d === d && hover?.u === ui
                return (
                  <span
                    key={u}
                    onMouseEnter={() => setHover({ d, u: ui })}
                    onTouchStart={() => setHover({ d, u: ui })}
                    className="h-7 rounded-[5px]"
                    style={{ background: kleur(n), boxShadow: actief ? '0 0 0 2px var(--label)' : undefined }}
                  />
                )
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="flex items-center justify-end gap-1.5 mt-3 t-caption text-[var(--label-3)]">
        Rustig
        {STAPPEN.map((s) => (
          <span key={s} className="w-4 h-3 rounded-[3px]" style={{ background: `color-mix(in srgb, var(--accent) ${Math.round(s * 100)}%, var(--surface))` }} />
        ))}
        Druk
      </div>
    </div>
  )
}

// ─── transactie-detail ────────────────────────────────────────────────────────

function TransactieSheet({ t, onSluit }: { t: Transactie; onSluit: () => void }) {
  const terugboeken = useTransactieStore((s) => s.terugboekenTransactie)
  const [zeker, setZeker] = useState(false)
  const [bezig, setBezig] = useState<'' | 'klant' | 'keuken'>('')
  const m = t.betaalmethode ? METHODE[t.betaalmethode] : undefined
  const kanTerug = IS_KASSA && !t.isTerugboeking && !t.isTerugGeboekt
  const printer = IS_KASSA && kanPrinten()

  async function klantbon() {
    if (!printer) { window.print(); return }
    setBezig('klant')
    const r = await printKlantbon(naarBon(t))
    setBezig('')
    toonMelding(r.ok ? 'Bon geprint.' : `Bon niet geprint: ${r.fout ?? 'onbekende fout'}`, r.ok ? 'succes' : 'fout')
  }

  async function keukenbon() {
    if (t.bestelnummer == null) return
    setBezig('keuken')
    const r = await printKeukenbon({
      bestelnummer: t.bestelnummer,
      bestelType: t.bestelType ?? 'afhalen',
      tijdstip: t.tijdstip,
      medewerker: t.medewerker,
      herdruk: true,
      regels: t.regels.map((r) => ({
        aantal: r.aantal,
        naam: r.naam,
        isKg: !Number.isInteger(r.aantal),
        opties: (r.subRegels ?? []).map((s) => s.naam),
      })),
    })
    setBezig('')
    toonMelding(r.ok ? `Keukenbon nr. ${t.bestelnummer} opnieuw geprint.` : `Keukenbon niet geprint: ${r.fout ?? 'onbekende fout'}`, r.ok ? 'succes' : 'fout')
  }

  return (
    <Sheet onClose={onSluit} width={460} label="Transactie">
      <SheetHeader
        title={t.isTerugboeking ? 'Terugboeking' : fmtEuro(t.totaal)}
        subtitle={`${datumLang(new Date(t.tijdstip))} · ${tijd(t.tijdstip)}${t.medewerker ? ` · ${t.medewerker}` : ''}`}
        onClose={onSluit}
      />
      <div className="px-6 flex flex-wrap gap-2 pb-4">
        {t.bestelnummer != null && <Badge tone="gray">Nr. {t.bestelnummer} · {t.bestelType === 'hier' ? 'Hier eten' : 'Afhalen'}</Badge>}
        {m && <Badge tone={m.tone}><m.icon size={12} /> {m.label}</Badge>}
        {t.isTerugboeking && <Badge tone="red">Terugboeking</Badge>}
        {t.isTerugGeboekt && <Badge tone="gray">Teruggeboekt</Badge>}
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto scroll-thin px-6">
        <div className="rounded-[16px] bg-white p-4 border border-[var(--separator)]">
          <BonView bon={naarBon(t)} />
        </div>
      </div>
      <div className="p-6 pt-4 space-y-2.5">
        {zeker ? (
          <div className="anim-rise space-y-2.5">
            <p className="t-subhead text-[var(--label-2)] text-center">
              Er wordt een tegenboeking van <b className="tabular-nums">{fmtEuro(-t.totaal)}</b> gemaakt. Geef het geld terug aan de klant.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <Button size="lg" onClick={() => setZeker(false)}>Annuleren</Button>
              <Button size="lg" variant="destructive" onClick={() => { terugboeken(t.id); onSluit() }}>Terugboeken</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className={`grid gap-2.5 ${kanTerug ? 'grid-cols-2' : 'grid-cols-1'}`}>
              <Button size="lg" variant="tinted" disabled={bezig !== ''} onClick={() => void klantbon()}>
                {bezig === 'klant' ? <Loader2 size={18} className="animate-spin" /> : <Printer size={18} />} Bon afdrukken
              </Button>
              {kanTerug && <Button size="lg" variant="destructive-tinted" onClick={() => setZeker(true)}><RotateCcw size={18} /> Terugboeken</Button>}
            </div>
            {printer && t.bestelnummer != null && !t.isTerugboeking && (
              <Button size="lg" variant="gray" full disabled={bezig !== ''} onClick={() => void keukenbon()}>
                {bezig === 'keuken' ? <Loader2 size={18} className="animate-spin" /> : <ChefHat size={18} />} Keukenbon opnieuw printen
              </Button>
            )}
          </div>
        )}
      </div>
    </Sheet>
  )
}

// ─── transactielijst (gegroepeerd per dag) ───────────────────────────────────

function TransactieLijst({ transacties }: { transacties: Transactie[] }) {
  const [gekozen, setGekozen] = useState<Transactie | null>(null)
  const [toonAlles, setToonAlles] = useState(false)
  const LIMIET = 150

  const dagen = useMemo(() => {
    const gesorteerd = [...transacties].sort((a, b) => b.tijdstip.localeCompare(a.tijdstip))
    const zichtbaar = toonAlles ? gesorteerd : gesorteerd.slice(0, LIMIET)
    const groepen: { dag: string; datum: Date; items: Transactie[]; totaal: number }[] = []
    for (const t of zichtbaar) {
      const d = new Date(t.tijdstip)
      const sleutel = d.toDateString()
      let g = groepen[groepen.length - 1]
      if (!g || g.dag !== sleutel) { g = { dag: sleutel, datum: d, items: [], totaal: 0 }; groepen.push(g) }
      g.items.push(t)
      g.totaal += t.totaal
    }
    return groepen
  }, [transacties, toonAlles])

  if (transacties.length === 0) {
    return <div className="card"><EmptyState icon={<Receipt size={28} />} title="Geen verkopen" text="In deze periode is nog niets verkocht." /></div>
  }

  return (
    <div className="space-y-6">
      {dagen.map((g) => (
        <section key={g.dag}>
          <div className="flex items-baseline justify-between px-4 mb-2">
            <h3 className="t-overline capitalize">{datumLang(g.datum)}</h3>
            <span className="t-footnote font-semibold tabular-nums text-[var(--label-2)]">{fmtEuro(g.totaal)}</span>
          </div>
          <div className="card overflow-hidden divide-y divide-[var(--separator)]">
            {g.items.map((t) => {
              const m = t.betaalmethode ? METHODE[t.betaalmethode] : undefined
              const Icoon = t.isTerugboeking ? RotateCcw : m?.icon ?? Receipt
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setGekozen(t)}
                  className="w-full flex items-center gap-3 px-4 min-h-[60px] py-2 text-left hover:bg-[var(--fill-3)] active:bg-[var(--fill-2)] transition-colors"
                >
                  <span className="hidden sm:block t-subhead tabular-nums text-[var(--label-3)] w-11 shrink-0">{tijd(t.tijdstip)}</span>
                  <span
                    className="w-8 h-8 rounded-full grid place-items-center shrink-0"
                    style={{
                      background: t.isTerugboeking ? 'var(--red-tint)' : m?.tone === 'green' ? 'var(--green-tint)' : m?.tone === 'orange' ? 'var(--orange-tint)' : 'var(--accent-tint)',
                      color: t.isTerugboeking ? 'var(--red)' : m?.tone === 'green' ? 'var(--green)' : m?.tone === 'orange' ? 'var(--orange)' : 'var(--accent-text)',
                    }}
                  >
                    <Icoon size={15} />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block t-subhead text-[var(--label)] truncate">
                      {t.regels.map((r) => `${r.aantal}× ${r.naam}`).join(', ')}
                    </span>
                    <span className="block t-footnote text-[var(--label-3)] truncate">
                      <span className="sm:hidden tabular-nums">{tijd(t.tijdstip)} · </span>
                      {t.bestelnummer != null && !t.isTerugboeking ? `Nr. ${t.bestelnummer} · ` : ''}
                      {t.isTerugboeking ? 'Terugboeking' : m?.label ?? '—'}{t.medewerker ? ` · ${t.medewerker}` : ''}
                    </span>
                  </span>
                  <span
                    className={`t-headline tabular-nums shrink-0 ${t.isTerugGeboekt ? 'line-through text-[var(--label-4)]' : ''}`}
                    style={{ color: t.isTerugboeking ? 'var(--red)' : undefined }}
                  >
                    {fmtEuro(t.totaal)}
                  </span>
                  <ChevronRight size={17} className="text-[var(--label-4)] shrink-0" />
                </button>
              )
            })}
          </div>
        </section>
      ))}
      {!toonAlles && transacties.length > LIMIET && (
        <div className="text-center">
          <Button variant="tinted" onClick={() => setToonAlles(true)}>Alle {transacties.length} verkopen tonen</Button>
        </div>
      )}
      {gekozen && <TransactieSheet t={gekozen} onSluit={() => setGekozen(null)} />}
    </div>
  )
}

// ─── pagina ───────────────────────────────────────────────────────────────────

export function RapportagesPage() {
  const transacties = useTransactieStore((s) => s.transacties)
  const filterTransacties = useTransactieStore((s) => s.filterTransacties)
  const laden = useTransactieStore((s) => s.laden)
  const laadFout = useTransactieStore((s) => s.laadFout)
  const laadPeriode = useTransactieStore((s) => s.laadPeriode)
  const currentStoreId = useAppStore((s) => s.currentStoreId)
  const medewerkers = usePersoneelStore((s) => s.medewerkers)
  const categorieLijst = useCategorieStore((s) => s.categorieen)
  const productLijst = useProductStore((s) => s.producten)

  const [maat, setMaat] = useState<Maat>('omzet')
  const [gekozenProduct, setGekozenProduct] = useState<string | null>(null)

  const [snel, setSnel] = useState<Snelkeuze>('vandaag')
  const [van, setVan] = useState(() => startVanDag(new Date()))
  const [tot, setTot] = useState(() => eindVanDag(new Date()))

  function kies(k: Snelkeuze) {
    const nu = new Date()
    setSnel(k)
    if (k === 'vandaag') { setVan(startVanDag(nu)); setTot(eindVanDag(nu)) }
    if (k === 'gisteren') { const g = new Date(nu); g.setDate(nu.getDate() - 1); setVan(startVanDag(g)); setTot(eindVanDag(g)) }
    if (k === 'week') { setVan(startVanWeek(nu)); setTot(eindVanDag(nu)) }
    if (k === 'maand') { setVan(startVanMaand(nu)); setTot(eindVanDag(nu)) }
  }

  // Periode ophalen uit Supabase; op de kassa vult dit alleen aan, offline blijft de lokale data staan
  useEffect(() => {
    if (currentStoreId) void laadPeriode(currentStoreId, van, tot)
  }, [currentStoreId, van, tot, laadPeriode])

  const gefilterd = useMemo(
    () => filterTransacties(van, tot),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [van, tot, filterTransacties, transacties],
  )

  const cijfers = useMemo(() => {
    const verkopen = gefilterd.filter((t) => !t.isTerugboeking)
    const omzet = gefilterd.reduce((s, t) => s + t.totaal, 0)
    const btw = gefilterd.reduce((s, t) => s + t.btw, 0)
    const perMethode: Record<string, number> = {}
    for (const t of gefilterd) {
      const k = t.betaalmethode ?? 'contant'
      // Gesplitst: het contante deel telt als contant, het pindeel als pin
      if (k === 'gesplitst' && t.contantCents != null && t.pinCents != null) {
        perMethode.contant = (perMethode.contant ?? 0) + t.contantCents / 100
        perMethode.pin = (perMethode.pin ?? 0) + t.pinCents / 100
        continue
      }
      perMethode[k] = (perMethode[k] ?? 0) + t.totaal
    }
    const terug = gefilterd.filter((t) => t.isTerugboeking)
    return {
      omzet, btw, aantal: verkopen.length,
      gemiddeld: verkopen.length ? omzet / verkopen.length : 0,
      perMethode,
      terugAantal: terug.length,
      terugBedrag: terug.reduce((s, t) => s + t.totaal, 0),
    }
  }, [gefilterd])

  const eenDag = startVanDag(van).getTime() === startVanDag(tot).getTime()

  // ── productresultaten ──
  const kgNamen = useMemo(() => new Set(productLijst.filter((p) => p.prijsType === 'kg').map((p) => p.naam)), [productLijst])
  const isKgRegel = (naam: string, aantal: number) => kgNamen.has(naam) || !Number.isInteger(aantal)
  /** Stuks in een regel: kg-regel telt als 1 product, terugboeking telt negatief */
  const stuksVan = (t: Transactie, r: Transactie['regels'][number]) =>
    (t.isTerugboeking ? -1 : 1) * (isKgRegel(r.naam, r.aantal) ? 1 : r.aantal)

  const productStats = useMemo<ProductStat[]>(() => {
    const m = new Map<string, ProductStat & { bonIds: Set<string> }>()
    for (const t of gefilterd) for (const r of t.regels) {
      const e = m.get(r.naam) ?? { naam: r.naam, categorie: r.categorie || 'Overig', aantal: 0, omzet: 0, isKg: false, bonnen: 0, bonIds: new Set<string>() }
      e.aantal += (t.isTerugboeking ? -1 : 1) * r.aantal
      e.omzet += r.prijs * r.aantal
      e.isKg = e.isKg || isKgRegel(r.naam, r.aantal)
      if (!t.isTerugboeking) e.bonIds.add(t.id)
      m.set(r.naam, e)
    }
    return [...m.values()]
      .map(({ bonIds, ...s }) => ({ ...s, bonnen: bonIds.size, aantal: Math.round(s.aantal * 1000) / 1000 }))
      .filter((s) => Math.abs(s.aantal) > 0.0005 || Math.abs(s.omzet) > 0.005)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gefilterd, kgNamen])

  const totaalStuks = useMemo(
    () => gefilterd.reduce((s, t) => s + t.regels.reduce((x, r) => x + stuksVan(t, r), 0), 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [gefilterd, kgNamen],
  )
  const gekozenStat = gekozenProduct ? productStats.find((s) => s.naam === gekozenProduct) ?? null : null
  // Gekozen product valt weg bij een andere periode zonder die verkopen
  useEffect(() => {
    if (gekozenProduct && !productStats.some((s) => s.naam === gekozenProduct)) setGekozenProduct(null)
  }, [gekozenProduct, productStats])

  const kleurVan = useMemo(() => {
    const m = new Map(categorieLijst.map((c) => [c.naam, c.kleur]))
    return (naam: string) => m.get(naam) ?? '#8E8E93'
  }, [categorieLijst])

  const staven = useMemo<Staaf[]>(() => {
    // Stuks in een transactie: alle producten, of alleen het gekozen product (dan in kg bij kg-producten)
    const stuksIn = (t: Transactie) => gekozenProduct
      ? t.regels.filter((r) => r.naam === gekozenProduct).reduce((s, r) => s + (t.isTerugboeking ? -1 : 1) * r.aantal, 0)
      : t.regels.reduce((s, r) => s + stuksVan(t, r), 0)
    const omzetIn = (t: Transactie) => gekozenProduct
      ? t.regels.filter((r) => r.naam === gekozenProduct).reduce((s, r) => s + r.prijs * r.aantal, 0)
      : t.totaal
    const telt = (t: Transactie) => !t.isTerugboeking && (!gekozenProduct || t.regels.some((r) => r.naam === gekozenProduct))

    if (eenDag) {
      // Per uur, alleen de uren waarin de truck open was (met marge)
      const perUur = Array.from({ length: 24 }, () => ({ w: 0, n: 0, s: 0 }))
      for (const t of gefilterd) {
        const u = new Date(t.tijdstip).getHours()
        perUur[u]!.w += omzetIn(t)
        perUur[u]!.s += stuksIn(t)
        if (telt(t)) perUur[u]!.n += 1
      }
      const actief = perUur.map((x, i) => (x.n || x.w ? i : -1)).filter((i) => i >= 0)
      const begin = actief.length ? Math.max(0, Math.min(...actief) - 1) : 10
      const eind = actief.length ? Math.min(23, Math.max(...actief) + 1) : 21
      const nuUur = new Date().getHours()
      const isVandaag = startVanDag(van).getTime() === startVanDag(new Date()).getTime()
      return perUur.slice(begin, eind + 1).map((x, j) => {
        const u = begin + j
        return { label: String(u), tip: `${u}:00–${u + 1}:00`, waarde: x.w, aantal: x.n, stuks: x.s, nadruk: isVandaag && u === nuUur }
      })
    }
    // Per dag over de periode
    const perDag = new Map<string, Transactie[]>()
    for (const t of gefilterd) {
      const k = new Date(t.tijdstip).toDateString()
      perDag.set(k, [...(perDag.get(k) ?? []), t])
    }
    const lijst: Staaf[] = []
    const d = startVanDag(van)
    const laatste = startVanDag(tot).getTime()
    let veiligheid = 0
    while (d.getTime() <= laatste && veiligheid++ < 400) {
      const sleutel = d.toDateString()
      const dagT = perDag.get(sleutel) ?? []
      lijst.push({
        label: lijstLabel(d, laatste - startVanDag(van).getTime() > 8 * 864e5),
        tip: datumLang(d),
        waarde: dagT.reduce((s, t) => s + omzetIn(t), 0),
        aantal: dagT.filter(telt).length,
        stuks: dagT.reduce((s, t) => s + stuksIn(t), 0),
        nadruk: sleutel === new Date().toDateString(),
      })
      d.setDate(d.getDate() + 1)
    }
    return lijst
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gefilterd, eenDag, van, tot, gekozenProduct, kgNamen])

  // Producten per dag (alleen bij meer dan één dag), nieuwste bovenaan
  const dagRijen = useMemo<DagRij[]>(() => {
    if (eenDag) return []
    const m = new Map<string, { datum: Date; verkopen: number; stuks: number; omzet: number; per: Map<string, number> }>()
    for (const t of gefilterd) {
      const d = startVanDag(new Date(t.tijdstip))
      const k = d.toDateString()
      const e = m.get(k) ?? { datum: d, verkopen: 0, stuks: 0, omzet: 0, per: new Map<string, number>() }
      if (!t.isTerugboeking) e.verkopen += 1
      e.omzet += t.totaal
      for (const r of t.regels) {
        const s = stuksVan(t, r)
        e.stuks += s
        e.per.set(r.naam, (e.per.get(r.naam) ?? 0) + s)
      }
      m.set(k, e)
    }
    return [...m.values()]
      .sort((a, b) => b.datum.getTime() - a.datum.getTime())
      .map((e) => {
        const top = [...e.per.entries()].sort((a, b) => b[1] - a[1])[0]
        return { datum: e.datum, verkopen: e.verkopen, stuks: e.stuks, omzet: e.omzet, top: top && top[1] > 0 ? `${top[0]} (${getal(top[1])})` : null }
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gefilterd, eenDag, kgNamen])

  // Drukte-raster weekdag × uur (alleen bij meer dan één dag)
  const drukte = useMemo(() => {
    if (eenDag) return null
    const verkopen = gefilterd.filter((t) => !t.isTerugboeking)
    if (verkopen.length === 0) return null
    const urenSet = new Set(verkopen.map((t) => new Date(t.tijdstip).getHours()))
    const min = Math.min(...urenSet), max = Math.max(...urenSet)
    const uren = Array.from({ length: max - min + 1 }, (_, i) => min + i)
    const raster = WEEKDAGEN.map(() => uren.map(() => 0))
    for (const t of verkopen) {
      const d = new Date(t.tijdstip)
      const rij = raster[weekdag(d)]
      const j = d.getHours() - min
      if (rij) rij[j] = (rij[j] ?? 0) + 1
    }
    return { raster, uren }
  }, [gefilterd, eenDag])

  const perCategorie = useMemo(() => {
    const m: Record<string, { w: number; n: number }> = {}
    for (const t of gefilterd) for (const r of t.regels) {
      const k = r.categorie || 'Overig'
      m[k] = m[k] ?? { w: 0, n: 0 }
      m[k]!.w += r.prijs * r.aantal
      m[k]!.n += t.isTerugboeking ? -r.aantal : r.aantal
    }
    return Object.entries(m).map(([naam, x]) => ({ naam, waarde: x.w, sub: `${Math.round(x.n * 100) / 100} st.` })).sort((a, b) => b.waarde - a.waarde)
  }, [gefilterd])

  const perMedewerker = useMemo(() => {
    const m: Record<string, { w: number; n: number }> = {}
    for (const t of gefilterd) {
      const k = t.medewerker ?? 'Onbekend'
      m[k] = m[k] ?? { w: 0, n: 0 }
      m[k]!.w += t.totaal
      if (!t.isTerugboeking) m[k]!.n += 1
    }
    return Object.entries(m).sort((a, b) => b[1].w - a[1].w).map(([naam, x], i) => {
      const mw = medewerkers.find((y) => y.naam.split(' ')[0] === naam)
      return {
        naam, waarde: x.w, sub: `${x.n} verkopen`,
        voor: (
          <span className="relative">
            <Avatar naam={naam} initialen={mw?.initialen ?? naam.slice(0, 2).toUpperCase()} kleur={mw?.kleur ?? '#8E8E93'} size={34} />
            {i === 0 && x.w > 0 && <Trophy size={13} className="absolute -top-1 -right-1 text-[var(--orange)] bg-[var(--surface)] rounded-full p-[1px]" />}
          </span>
        ),
      }
    })
  }, [gefilterd, medewerkers])

  const periodeTekst = eenDag ? datumLang(van) : `${datumKort(van)} – ${datumKort(tot)}`

  function exportCsv() {
    const getal = (n: number) => n.toFixed(2).replace('.', ',')
    const cel = (s: string) => `"${s.replace(/"/g, '""')}"`
    const rijen = [
      ['Datum', 'Tijd', 'Bestelnr', 'Afhalen/hier', 'Transactie', 'Medewerker', 'Betaalmethode', 'Contant', 'Pin', 'Producten', 'Btw', 'Totaal', 'Soort'],
      ...[...gefilterd].sort((a, b) => a.tijdstip.localeCompare(b.tijdstip)).map((t) => [
        naarInvoer(new Date(t.tijdstip)), tijd(t.tijdstip),
        t.bestelnummer != null ? String(t.bestelnummer) : '',
        t.bestelType === 'hier' ? 'Hier eten' : t.bestelType === 'afhalen' ? 'Afhalen' : '',
        t.id, t.medewerker ?? '',
        t.betaalmethode ? METHODE[t.betaalmethode]?.label ?? t.betaalmethode : '',
        t.betaalmethode === 'gesplitst' && t.contantCents != null ? getal(t.contantCents / 100) : t.betaalmethode === 'contant' ? getal(t.totaal) : '',
        t.betaalmethode === 'gesplitst' && t.pinCents != null ? getal(t.pinCents / 100) : t.betaalmethode === 'pin' ? getal(t.totaal) : '',
        t.regels.map((r) => `${r.aantal}x ${r.naam}`).join(' | '),
        getal(t.btw), getal(t.totaal), t.isTerugboeking ? 'Terugboeking' : 'Verkoop',
      ]),
    ]
    // Puntkomma + komma-decimalen + BOM: opent direct goed in Nederlandse Excel
    const csv = '﻿' + rijen.map((r) => r.map((c) => cel(String(c))).join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `omzet-${naarInvoer(van)}${eenDag ? '' : `-tm-${naarInvoer(tot)}`}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  function exportProductenCsv() {
    const getal2 = (n: number) => n.toFixed(2).replace('.', ',')
    const cel = (s: string) => `"${s.replace(/"/g, '""')}"`
    const rijen = [
      ['Product', 'Categorie', 'Aantal', 'Eenheid', 'In verkopen', 'Omzet'],
      ...[...productStats].sort((a, b) => b.omzet - a.omzet).map((s) => [
        s.naam, s.categorie, s.isKg ? getal2(s.aantal) : String(Math.round(s.aantal)), s.isKg ? 'kg' : 'stuks',
        String(s.bonnen), getal2(s.omzet),
      ]),
    ]
    const csv = '﻿' + rijen.map((r) => r.map((c) => cel(String(c))).join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `producten-${naarInvoer(van)}${eenDag ? '' : `-tm-${naarInvoer(tot)}`}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  function exportPdf() {
    const w = window.open('', '_blank', 'width=820,height=640')
    if (!w) return
    const rijen = [...gefilterd].sort((a, b) => a.tijdstip.localeCompare(b.tijdstip)).map((t) => `
      <tr${t.isTerugboeking ? ' class="terug"' : ''}>
        <td>${naarInvoer(new Date(t.tijdstip))}</td><td>${tijd(t.tijdstip)}</td>
        <td>${escapeHtml(t.medewerker ?? '—')}</td>
        <td>${escapeHtml(t.isTerugboeking ? 'Terugboeking' : (t.betaalmethode ? METHODE[t.betaalmethode]?.label ?? t.betaalmethode : '—'))}</td>
        <td class="r">${fmtEuro(t.btw)}</td><td class="r b">${fmtEuro(t.totaal)}</td>
      </tr>`).join('')
    const methodes = Object.entries(cijfers.perMethode).map(([k, v]) =>
      `<div class="m"><div class="l">${escapeHtml(METHODE[k]?.label ?? k)}</div><div class="v">${fmtEuro(v)}</div></div>`).join('')
    w.document.write(`<!DOCTYPE html><html lang="nl"><head><meta charset="utf-8"><title>Omzet ${escapeHtml(periodeTekst)}</title>
      <style>
        body{font-family:-apple-system,'Segoe UI',system-ui,sans-serif;font-size:12px;padding:28px;color:#1d1d1f}
        h1{font-size:24px;font-weight:700;letter-spacing:-.02em;margin:0}
        .sub{color:#6e6e73;margin:4px 0 22px}
        .g{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:14px}
        .m{border:1px solid #e5e5ea;border-radius:12px;padding:12px}
        .l{font-size:10px;color:#6e6e73;text-transform:uppercase;letter-spacing:.04em;font-weight:600}
        .v{font-size:18px;font-weight:700;margin-top:4px;font-variant-numeric:tabular-nums}
        table{width:100%;border-collapse:collapse;margin-top:18px;font-variant-numeric:tabular-nums}
        th{text-align:left;padding:7px 8px;border-bottom:1px solid #d2d2d7;font-size:10px;text-transform:uppercase;color:#6e6e73;letter-spacing:.04em}
        td{padding:6px 8px;border-bottom:1px solid #f2f2f7}
        .r{text-align:right}.b{font-weight:600}.terug td{color:#d70015}
        tfoot td{font-weight:700;border-top:1.5px solid #1d1d1f;border-bottom:0}
      </style></head><body>
      <h1>Omzetoverzicht</h1><div class="sub">${escapeHtml(periodeTekst)}</div>
      <div class="g">
        <div class="m"><div class="l">Omzet</div><div class="v">${fmtEuro(cijfers.omzet)}</div></div>
        <div class="m"><div class="l">Verkopen</div><div class="v">${cijfers.aantal}</div></div>
        <div class="m"><div class="l">Gemiddeld</div><div class="v">${fmtEuro(cijfers.gemiddeld)}</div></div>
        <div class="m"><div class="l">Btw</div><div class="v">${fmtEuro(cijfers.btw)}</div></div>
      </div>
      <div class="g">${methodes}</div>
      ${productStats.length ? `<table><thead><tr><th>Topproducten</th><th>Categorie</th><th class="r">Aantal</th><th class="r">Omzet</th></tr></thead><tbody>
        ${[...productStats].sort((a, b) => b.omzet - a.omzet).slice(0, 15).map((s) =>
          `<tr><td>${escapeHtml(s.naam)}</td><td>${escapeHtml(s.categorie)}</td><td class="r">${escapeHtml(fmtAantal(s.aantal, s.isKg))}</td><td class="r b">${fmtEuro(s.omzet)}</td></tr>`).join('')}
        </tbody></table>` : ''}
      <table><thead><tr><th>Datum</th><th>Tijd</th><th>Medewerker</th><th>Betaling</th><th class="r">Btw</th><th class="r">Totaal</th></tr></thead>
      <tbody>${rijen}</tbody>
      <tfoot><tr><td colspan="4">Totaal</td><td class="r">${fmtEuro(cijfers.btw)}</td><td class="r">${fmtEuro(cijfers.omzet)}</td></tr></tfoot></table>
      </body></html>`)
    w.document.close()
    setTimeout(() => w.print(), 400)
  }

  const contant = cijfers.perMethode.contant ?? 0
  const pin = cijfers.perMethode.pin ?? 0
  const overig = Object.entries(cijfers.perMethode).filter(([k]) => k !== 'contant' && k !== 'pin').reduce((s, [, v]) => s + v, 0)

  const status = laden
    ? { icon: <Loader2 size={13} className="animate-spin" />, tekst: 'Bijwerken…', kleur: 'var(--label-3)' }
    : laadFout
    ? { icon: <WifiOff size={13} />, tekst: IS_KASSA ? 'Offline — verkopen van deze kassa' : 'Offline — mogelijk niet actueel', kleur: 'var(--orange)' }
    : { icon: <Wifi size={13} />, tekst: IS_KASSA ? 'Bijgewerkt' : 'Live', kleur: 'var(--green)' }

  return (
    <div className="flex-1 overflow-y-auto scroll-thin bg-[var(--bg)]">
      <div className="max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-10 pt-1 md:pt-8 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <PageHeader
          title="Rapportages"
          subtitle={
            <span className="inline-flex items-center gap-2">
              <span className="capitalize">{periodeTekst}</span>
              <span className="inline-flex items-center gap-1 font-medium" style={{ color: status.kleur }}>· {status.icon} {status.tekst}</span>
            </span>
          }
          actions={
            <>
              <Button variant="gray" onClick={exportCsv} disabled={gefilterd.length === 0}><Download size={16} /> Excel</Button>
              <Button variant="gray" onClick={exportProductenCsv} disabled={productStats.length === 0}><Download size={16} /> Producten</Button>
              <Button variant="gray" onClick={exportPdf} disabled={gefilterd.length === 0}><FileText size={16} /> PDF</Button>
            </>
          }
        />

        {/* Periode: één rij, boven alle cijfers */}
        <div className="flex flex-wrap items-center gap-3 mb-6">
          <div className="w-full sm:w-[440px]">
            <Segmented
              value={snel === 'eigen' ? ('' as Snelkeuze) : snel}
              onChange={kies}
              options={[
                { value: 'vandaag', label: 'Vandaag' },
                { value: 'gisteren', label: 'Gisteren' },
                { value: 'week', label: 'Week' },
                { value: 'maand', label: 'Maand' },
              ]}
            />
          </div>
          <div className="flex items-center gap-2 t-subhead text-[var(--label-3)]">
            <input
              type="date"
              aria-label="Vanaf"
              value={naarInvoer(van)}
              max={naarInvoer(tot)}
              onChange={(e) => { if (e.target.value) { setVan(startVanDag(vanInvoer(e.target.value))); setSnel('eigen') } }}
              className={`h-9 px-3 rounded-[10px] t-subhead text-[var(--label)] outline-none ${snel === 'eigen' ? 'bg-[var(--accent-tint)] ring-1 ring-[var(--accent)]' : 'bg-[var(--fill-2)]'}`}
            />
            –
            <input
              type="date"
              aria-label="Tot en met"
              value={naarInvoer(tot)}
              min={naarInvoer(van)}
              onChange={(e) => { if (e.target.value) { setTot(eindVanDag(vanInvoer(e.target.value))); setSnel('eigen') } }}
              className={`h-9 px-3 rounded-[10px] t-subhead text-[var(--label)] outline-none ${snel === 'eigen' ? 'bg-[var(--accent-tint)] ring-1 ring-[var(--accent)]' : 'bg-[var(--fill-2)]'}`}
            />
          </div>
        </div>

        <div key={`${van.getTime()}-${tot.getTime()}`} className="anim-rise space-y-4">
          {/* Kerncijfers */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="col-span-2 lg:col-span-1">
              <Kerncijfer groot label="Omzet" waarde={fmtEuro(cijfers.omzet)} sub={`incl. ${fmtEuro(cijfers.btw)} btw`} />
            </div>
            <Kerncijfer label="Verkopen" waarde={String(cijfers.aantal)} sub={cijfers.terugAantal ? `${cijfers.terugAantal} teruggeboekt (${fmtEuro(cijfers.terugBedrag)})` : undefined} />
            <Kerncijfer
              label="Producten verkocht"
              waarde={getal(totaalStuks)}
              sub={!eenDag && dagRijen.length > 0
                ? `gem. ${getal(totaalStuks / dagRijen.length, 1)} per verkoopdag`
                : cijfers.aantal > 0 ? `gem. ${getal(totaalStuks / cijfers.aantal, 1)} per bon` : undefined}
            />
            <div className="col-span-2 lg:col-span-1"><Kerncijfer label="Gemiddelde bon" waarde={fmtEuro(cijfers.gemiddeld)} /></div>
            <div className="card p-5 col-span-2 lg:col-span-1 flex flex-col justify-between min-h-[118px]">
              <p className="t-overline">Betaalwijze</p>
              <div className="space-y-1.5">
                <p className="flex items-center justify-between t-subhead">
                  <span className="inline-flex items-center gap-2 text-[var(--label-2)]"><Banknote size={15} className="text-[var(--green)]" /> Contant (in kas)</span>
                  <span className="font-semibold tabular-nums text-[var(--label)]">{fmtEuro(contant)}</span>
                </p>
                <p className="flex items-center justify-between t-subhead">
                  <span className="inline-flex items-center gap-2 text-[var(--label-2)]"><CreditCard size={15} className="text-[var(--accent-text)]" /> Pin</span>
                  <span className="font-semibold tabular-nums text-[var(--label)]">{fmtEuro(pin)}</span>
                </p>
                {overig !== 0 && (
                  <p className="flex items-center justify-between t-subhead">
                    <span className="inline-flex items-center gap-2 text-[var(--label-2)]"><Gift size={15} className="text-[var(--orange)]" /> Overig</span>
                    <span className="font-semibold tabular-nums text-[var(--label)]">{fmtEuro(overig)}</span>
                  </p>
                )}
              </div>
            </div>
          </div>

          <OmzetDiagram
            titel={`${gekozenStat ? gekozenStat.naam : maat === 'omzet' ? 'Omzet' : 'Producten'} per ${eenDag ? 'uur' : 'dag'}`}
            staven={staven}
            maat={maat}
            eenheidKg={!!gekozenStat?.isKg}
            kop={
              <div className="flex items-center gap-2">
                {gekozenStat && (
                  <button
                    type="button"
                    onClick={() => setGekozenProduct(null)}
                    className="press h-8 pl-3 pr-2 rounded-full inline-flex items-center gap-1.5 t-footnote font-semibold bg-[var(--accent-tint)] text-[var(--accent-text)]"
                  >
                    {gekozenStat.naam} <X size={14} />
                  </button>
                )}
                <div className="w-[210px]">
                  <Segmented value={maat} onChange={setMaat} options={[{ value: 'omzet', label: 'Omzet' }, { value: 'stuks', label: 'Aantal' }]} />
                </div>
              </div>
            }
          />

          <TopProducten
            stats={productStats}
            kleurVan={kleurVan}
            gekozen={gekozenProduct}
            onKies={(naam) => { setGekozenProduct(naam); if (naam) setMaat('stuks') }}
          />

          {dagRijen.length > 1 && <ProductenPerDag dagen={dagRijen} />}

          {drukte && <DrukteKaart raster={drukte.raster} uren={drukte.uren} />}

          <div className="grid lg:grid-cols-2 gap-4">
            <Ranglijst titel="Per categorie" rijen={perCategorie} leeg="Nog geen verkopen" />
            <Ranglijst titel="Per medewerker" rijen={perMedewerker} leeg="Nog geen verkopen" />
          </div>

          <div className="pt-4">
            <h2 className="t-title2 text-[var(--label)] mb-4">Verkopen</h2>
            <TransactieLijst transacties={gefilterd} />
          </div>
        </div>
      </div>
    </div>
  )
}

function lijstLabel(d: Date, compact: boolean) {
  return compact ? String(d.getDate()) : d.toLocaleDateString('nl-NL', { weekday: 'short' }).replace('.', '')
}
