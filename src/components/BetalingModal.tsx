import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronLeft, Banknote, CreditCard, Gift, Delete, Check, X,
  Printer, Loader2, WifiOff, ChevronRight, AlertTriangle, RotateCw, Split, ChefHat,
} from 'lucide-react'
import { useMollieTerminal } from '../hooks/useMollieTerminal'
import { useBetalingStore } from '../store/useBetalingStore'
import { useCartStore } from '../store/useCartStore'
import { useTransactieStore } from '../store/useTransactieStore'
import { useKortingStore } from '../store/useKortingStore'
import { usePersoneelStore } from '../store/usePersoneelStore'
import { useAppStore } from '../store/useAppStore'
import { useProductStore } from '../store/useProductStore'
import { useInstellingenStore } from '../store/useInstellingenStore'
import { toonMelding } from '../store/useMeldingStore'
import { berekenKortingen, berekenItemKortingMap } from '../utils/kortingBerekening'
import { volgendBestelnummer } from '../utils/bestelnummer'
import {
  kanPrinten, openLade, printKeukenbon, printKlantbon, keukenRegelsUitCart, type KeukenbonData,
} from '../lib/printer'
import { BonView } from './BonView'
import { Button, IconButton, Sheet, SheetHeader, fmtEuro } from './ui'
import type { Betaalmethode, BonData, CartItem, Transactie } from '../types'

// ─── helpers ──────────────────────────────────────────────────────────────────

const fmt = (cents: number) => fmtEuro(cents / 100)

type Scherm = 'methode' | 'contant' | 'pin' | 'cadeaubon' | 'splits' | 'splits-pin' | 'bon'

/** Moet deze bestelling naar de keuken? Ja zodra één product het vinkje heeft. */
function heeftKeukenbon(items: CartItem[]): boolean {
  const producten = useProductStore.getState().producten
  return items.some((i) => {
    // Producten met variaties/extra's hebben een samengesteld id: "productId__variatie__extras"
    const basisId = i.product.id.split('__')[0]
    const actueel = producten.find((p) => p.id === basisId)
    return actueel ? Boolean(actueel.keukenbon) : Boolean(i.product.keukenbon)
  })
}

/** Sneltoetsen negeren als er in een tekstveld getypt wordt */
function inVeld(e: KeyboardEvent) {
  const el = e.target as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
}

function TerugKnop({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <IconButton label="Terug" onClick={onClick} disabled={disabled} className="disabled:opacity-30 disabled:pointer-events-none">
      <ChevronLeft size={20} strokeWidth={2.4} />
    </IconButton>
  )
}

/** Groot bedrag in het midden van een scherm */
function Bedrag({ label, cents, tone = 'label' }: { label: string; cents: number; tone?: 'label' | 'green' | 'red' }) {
  const kleur = tone === 'green' ? 'var(--green)' : tone === 'red' ? 'var(--red)' : 'var(--label)'
  return (
    <div className="text-center">
      <p className="t-overline">{label}</p>
      <p className="tabular-nums font-bold tracking-[-0.03em] text-[52px] leading-[60px] mt-1" style={{ color: kleur }}>
        {fmt(cents)}
      </p>
    </div>
  )
}

// ─── methode kiezen ───────────────────────────────────────────────────────────

function MethodeKeuze({
  totaal, kortingBedrag, onKies, onSluiten,
}: {
  totaal: number
  kortingBedrag: number
  onKies: (s: Scherm) => void
  onSluiten: () => void
}) {
  const netto = Math.max(0, totaal - kortingBedrag)

  // Sneltoetsen voor wie een toetsenbord heeft: 1 contant, 2 pin, 3 cadeaubon
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (inVeld(e)) return
      if (e.key === '1') onKies('contant')
      else if (e.key === '2') onKies('pin')
      else if (e.key === '3') onKies('splits')
      else if (e.key === '4') onKies('cadeaubon')
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onKies])

  return (
    <>
      <SheetHeader title="Afrekenen" onClose={onSluiten} />

      <div className="px-6 pb-2">
        <div className="text-center py-4">
          <p className="tabular-nums font-bold tracking-[-0.035em] text-[60px] leading-[66px] text-[var(--label)]">
            {fmtEuro(netto)}
          </p>
          {kortingBedrag > 0 && (
            <p className="t-subhead mt-1">
              <span className="line-through text-[var(--label-3)] tabular-nums">{fmtEuro(totaal)}</span>
              <span className="ml-2 font-semibold text-[var(--green)] tabular-nums">−{fmtEuro(kortingBedrag)} korting</span>
            </p>
          )}
        </div>
      </div>

      <div className="px-6 pb-6 space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <MethodeTegel
            icon={<Banknote size={30} strokeWidth={2} />}
            label="Contant"
            kleur="var(--green-bright)"
            tint="var(--green-tint)"
            sneltoets="1"
            onClick={() => onKies('contant')}
          />
          <MethodeTegel
            icon={<CreditCard size={30} strokeWidth={2} />}
            label="Pinnen"
            kleur="var(--accent)"
            tint="var(--accent-tint)"
            sneltoets="2"
            onClick={() => onKies('pin')}
          />
        </div>

        <div className="rounded-[18px] bg-[var(--fill-3)] overflow-hidden divide-y divide-[var(--separator)]">
          <MethodeRij
            icon={<Split size={20} />}
            kleur="#FF9500"
            label="Splitsen"
            sub="Deel contant, rest pinnen"
            sneltoets="3"
            onClick={() => onKies('splits')}
          />
          <MethodeRij
            icon={<Gift size={20} />}
            kleur="#AF52DE"
            label="Cadeaubon"
            sneltoets="4"
            onClick={() => onKies('cadeaubon')}
          />
        </div>
      </div>
    </>
  )
}

function MethodeRij({
  icon, kleur, label, sub, sneltoets, onClick,
}: { icon: React.ReactNode; kleur: string; label: string; sub?: string; sneltoets: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-4 h-16 px-4 text-left hover:bg-[var(--fill-3)] active:bg-[var(--fill-2)] transition-colors"
    >
      <span className="w-10 h-10 rounded-[12px] grid place-items-center text-white" style={{ background: kleur }}>
        {icon}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block t-headline text-[var(--label)]">{label}</span>
        {sub && <span className="block t-footnote text-[var(--label-3)]">{sub}</span>}
      </span>
      <kbd className="hidden lg:inline t-caption text-[var(--label-4)]">{sneltoets}</kbd>
      <ChevronRight size={18} className="text-[var(--label-4)]" />
    </button>
  )
}

function MethodeTegel({
  icon, label, kleur, tint, sneltoets, onClick,
}: { icon: React.ReactNode; label: string; kleur: string; tint: string; sneltoets: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="press relative flex flex-col items-center justify-center gap-3 h-[148px] rounded-[22px] hover:brightness-[0.98]"
      style={{ background: tint }}
    >
      <span
        className="w-[60px] h-[60px] rounded-[18px] grid place-items-center text-white"
        style={{ background: kleur, boxShadow: `0 6px 16px color-mix(in srgb, ${kleur} 35%, transparent)` }}
      >
        {icon}
      </span>
      <span className="t-headline text-[var(--label)]">{label}</span>
      <kbd className="hidden lg:block absolute top-3 right-4 t-caption text-[var(--label-4)]">{sneltoets}</kbd>
    </button>
  )
}

// ─── contant ──────────────────────────────────────────────────────────────────

const BILJETTEN = [500, 1000, 2000, 5000, 10000]

function ContantBetaling({
  totaalInCents, onBevestig, onTerug,
}: {
  totaalInCents: number
  onBevestig: (betaaldCents: number) => void
  onTerug: () => void
}) {
  const [cents, setCents] = useState(0)

  const heeftBetaald = cents > 0
  const wisselgeld = cents - totaalInCents
  const kanBevestigen = cents >= totaalInCents

  // Alleen biljetten die het bedrag dekken zijn zinvol als snelkeuze
  const snel = useMemo(() => {
    const dekkend = BILJETTEN.filter((b) => b >= totaalInCents && b !== totaalInCents)
    return dekkend.slice(0, 3)
  }, [totaalInCents])

  useCijferToetsenbord(setCents, () => { if (kanBevestigen) onBevestig(cents) })

  return (
    <>
      <SheetHeader
        leading={<TerugKnop onClick={onTerug} />}
        title="Contant"
        subtitle={<>Te betalen <span className="font-semibold text-[var(--label)] tabular-nums">{fmt(totaalInCents)}</span></>}
      />

      <div className="px-6 pb-6 space-y-4 overflow-y-auto">
        {/* Ontvangen + wisselgeld: het wisselgeld is wat de kassier moet zien */}
        <div className="grid grid-cols-2 rounded-[20px] bg-[var(--fill-3)] overflow-hidden">
          <div className="p-4">
            <p className="t-overline">Ontvangen</p>
            <p className={`tabular-nums font-bold text-[30px] leading-[36px] tracking-[-0.02em] mt-1 ${heeftBetaald ? 'text-[var(--label)]' : 'text-[var(--label-4)]'}`}>
              {fmt(cents)}
            </p>
          </div>
          <div
            className="p-4 transition-colors duration-300"
            style={{ background: !heeftBetaald ? 'transparent' : wisselgeld >= 0 ? 'var(--green-tint)' : 'var(--red-tint)' }}
          >
            <p className="t-overline">{heeftBetaald && wisselgeld < 0 ? 'Nog te weinig' : 'Wisselgeld'}</p>
            <p
              key={heeftBetaald ? (wisselgeld >= 0 ? 'ok' : 'tekort') : 'leeg'}
              className="anim-pop tabular-nums font-bold text-[30px] leading-[36px] tracking-[-0.02em] mt-1"
              style={{ color: !heeftBetaald ? 'var(--label-4)' : wisselgeld >= 0 ? 'var(--green)' : 'var(--red)' }}
            >
              {fmt(heeftBetaald ? Math.abs(wisselgeld) : 0)}
            </p>
          </div>
        </div>

        {/* Snelkeuze */}
        <div className="grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => setCents(totaalInCents)}
            className={`press h-12 rounded-[14px] t-subhead font-semibold ${cents === totaalInCents ? 'bg-[var(--accent)] text-white' : 'bg-[var(--accent-tint)] text-[var(--accent-text)]'}`}
          >
            Gepast
          </button>
          {snel.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCents(c)}
              className={`press h-12 rounded-[14px] t-subhead font-semibold tabular-nums ${cents === c ? 'bg-[var(--label)] text-[var(--surface)]' : 'bg-[var(--fill-2)] text-[var(--label)]'}`}
            >
              {fmtEuro(c / 100).replace(',00', '')}
            </button>
          ))}
        </div>

        <CijferToetsen setCents={setCents} />

        <Button variant="success" size="xl" full disabled={!kanBevestigen} onClick={() => onBevestig(cents)}>
          <Check size={24} strokeWidth={2.6} />
          {kanBevestigen ? 'Bevestigen' : 'Voer ontvangen bedrag in'}
        </Button>
      </div>
    </>
  )
}

// ─── gedeelde cijferinvoer (bedrag in centen) ────────────────────────────────

type ZetCents = (f: (c: number) => number) => void

const voegCijferToe = (c: number, d: number) => {
  const next = c * 10 + d
  return next > 9_999_99 ? c : next
}

/** Fysiek toetsenbord: cijfers, Backspace, Delete (wissen), Enter (bevestigen) */
function useCijferToetsenbord(setCents: ZetCents, onEnter: () => void) {
  const enterRef = useRef(onEnter)
  enterRef.current = onEnter
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (inVeld(e)) return
      if (/^[0-9]$/.test(e.key)) setCents((c) => voegCijferToe(c, Number(e.key)))
      else if (e.key === 'Backspace') setCents((c) => Math.floor(c / 10))
      else if (e.key === 'Delete') setCents(() => 0)
      else if (e.key === 'Enter') { e.preventDefault(); enterRef.current() }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [setCents])
}

function CijferToetsen({ setCents }: { setCents: ZetCents }) {
  const toets = 'press h-[60px] rounded-[16px] grid place-items-center text-[26px] font-medium tabular-nums select-none'
  return (
    <div className="grid grid-cols-3 gap-2">
      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
        <button key={n} type="button" onClick={() => setCents((c) => voegCijferToe(c, n))} className={`${toets} bg-[var(--fill-3)] hover:bg-[var(--fill-2)] text-[var(--label)]`}>
          {n}
        </button>
      ))}
      <button type="button" onClick={() => setCents(() => 0)} className={`${toets} !text-[17px] !font-semibold bg-[var(--red-tint)] text-[var(--red)]`}>
        Wis
      </button>
      <button type="button" onClick={() => setCents((c) => voegCijferToe(c, 0))} className={`${toets} bg-[var(--fill-3)] hover:bg-[var(--fill-2)] text-[var(--label)]`}>
        0
      </button>
      <button type="button" aria-label="Laatste cijfer wissen" onClick={() => setCents((c) => Math.floor(c / 10))} className={`${toets} bg-[var(--fill-3)] hover:bg-[var(--fill-2)] text-[var(--label-2)]`}>
        <Delete size={24} />
      </button>
    </div>
  )
}

// ─── splitsen: deel contant, rest pinnen ─────────────────────────────────────

function SplitsBetaling({
  totaalInCents, contantCents, setContantCents, onVerder, onTerug,
}: {
  totaalInCents: number
  contantCents: number
  setContantCents: ZetCents
  onVerder: () => void
  onTerug: () => void
}) {
  const rest = totaalInCents - contantCents
  const geldig = contantCents > 0 && contantCents < totaalInCents
  const teVeel = contantCents >= totaalInCents

  // Snelkeuze: ronde bedragen onder het totaal, plus de helft
  const snel = useMemo(() => {
    const opties = new Set<number>()
    const helft = Math.round(totaalInCents / 2 / 100) * 100
    if (helft > 0 && helft < totaalInCents) opties.add(helft)
    for (const b of [500, 1000, 2000, 5000]) if (b < totaalInCents) opties.add(b)
    return [...opties].sort((a, b) => a - b).slice(-4)
  }, [totaalInCents])

  useCijferToetsenbord(setContantCents, () => { if (geldig) onVerder() })

  return (
    <>
      <SheetHeader
        leading={<TerugKnop onClick={onTerug} />}
        title="Splitsen"
        subtitle={<>Te betalen <span className="font-semibold text-[var(--label)] tabular-nums">{fmt(totaalInCents)}</span></>}
      />

      <div className="px-6 pb-6 space-y-4 overflow-y-auto">
        <div className="grid grid-cols-2 rounded-[20px] bg-[var(--fill-3)] overflow-hidden">
          <div className="p-4" style={{ background: contantCents > 0 ? 'var(--green-tint)' : 'transparent' }}>
            <p className="t-overline flex items-center gap-1.5"><Banknote size={13} /> Contant</p>
            <p className={`tabular-nums font-bold text-[30px] leading-[36px] tracking-[-0.02em] mt-1 ${contantCents > 0 ? 'text-[var(--green)]' : 'text-[var(--label-4)]'}`}>
              {fmt(contantCents)}
            </p>
          </div>
          <div className="p-4" style={{ background: geldig ? 'var(--accent-tint)' : 'transparent' }}>
            <p className="t-overline flex items-center gap-1.5"><CreditCard size={13} /> Rest pinnen</p>
            <p className={`tabular-nums font-bold text-[30px] leading-[36px] tracking-[-0.02em] mt-1 ${geldig ? 'text-[var(--accent-text)]' : 'text-[var(--label-4)]'}`}>
              {fmt(Math.max(0, rest))}
            </p>
          </div>
        </div>

        {snel.length > 0 && (
          <div className="grid grid-cols-4 gap-2">
            {snel.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setContantCents(() => c)}
                className={`press h-12 rounded-[14px] t-subhead font-semibold tabular-nums ${contantCents === c ? 'bg-[var(--label)] text-[var(--surface)]' : 'bg-[var(--fill-2)] text-[var(--label)]'}`}
              >
                {fmtEuro(c / 100).replace(',00', '')}
              </button>
            ))}
          </div>
        )}

        <CijferToetsen setCents={setContantCents} />

        {teVeel && (
          <p className="t-footnote text-center text-[var(--red)] -mb-1">
            Contant dekt het hele bedrag — kies dan gewoon Contant.
          </p>
        )}
        <Button variant="primary" size="xl" full disabled={!geldig} onClick={onVerder}>
          <CreditCard size={22} />
          {geldig ? <>Rest pinnen <span className="tabular-nums">{fmt(rest)}</span></> : 'Voer het contante deel in'}
        </Button>
      </div>
    </>
  )
}

// ─── Mollie terminal ──────────────────────────────────────────────────────────

const IS_TEST_MODUS = import.meta.env.VITE_MOLLIE_TEST_MODE === 'true'

function TerminalBetaling({
  totaalInCents, label, notitie, onGeslaagd, onTerug,
}: {
  totaalInCents: number
  label: string
  /** Extra regel onder het bedrag, bijv. "Contant al ontvangen: € 10,00" */
  notitie?: React.ReactNode
  onGeslaagd: () => void
  onTerug: () => void
}) {
  const {
    status, foutmelding, terminals, testUrl, verbindingWeg, betalingId,
    geslagenTerminalId,
    laadTerminals, startBetaling, annuleer, opnieuw,
  } = useMollieTerminal()
  const [bevestigHandmatig, setBevestigHandmatig] = useState(false)

  // Opgeslagen terminal → direct starten; anders terminals laden om te kiezen
  useEffect(() => {
    if (status !== 'idle') return
    if (geslagenTerminalId) void startBetaling(totaalInCents, geslagenTerminalId)
    else void laadTerminals()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status])

  useEffect(() => {
    if (status === 'geslaagd') onGeslaagd()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status])

  const statusLabel: Record<typeof status, string> = {
    idle:             'Opstarten…',
    terminals_laden:  'Terminals zoeken…',
    terminal_kiezen:  'Kies een betaalterminal',
    betaling_starten: 'Bedrag naar terminal sturen…',
    wachten:          'Wacht op de klant',
    annuleren:        'Annuleren op terminal…',
    geslaagd:         'Betaling geslaagd',
    mislukt:          'Betaling mislukt',
    fout:             'Geen verbinding met betaalsysteem',
  }

  const isLaden   = ['idle', 'terminals_laden', 'betaling_starten', 'annuleren'].includes(status)
  const isWachten = status === 'wachten'
  const isFout    = status === 'mislukt' || status === 'fout'
  // Terug mag alleen als er geen betaling op de terminal kan staan
  const magTerug  = !betalingId && (status === 'terminal_kiezen' || status === 'fout' || status === 'terminals_laden')

  async function annuleren() {
    const gestopt = await annuleer()
    if (gestopt) onTerug()
  }

  const kleur = status === 'geslaagd' ? 'var(--green-bright)' : isFout ? 'var(--red-bright)' : 'var(--accent)'

  return (
    <>
      <SheetHeader leading={<TerugKnop onClick={onTerug} disabled={!magTerug} />} title={label} />

      <div className="px-6 pb-6 flex flex-col items-center gap-6 overflow-y-auto">
        <div className="flex flex-col items-center">
          <Bedrag label="Te betalen" cents={totaalInCents} />
          {notitie && <p className="t-subhead text-[var(--label-2)] mt-2 px-3 py-1.5 rounded-full bg-[var(--green-tint)]">{notitie}</p>}
        </div>

        {bevestigHandmatig ? (
          <div className="anim-rise w-full space-y-3">
            <div className="rounded-[18px] p-4 bg-[var(--orange-tint)]">
              <p className="t-headline text-[var(--label)] flex items-center gap-2">
                <AlertTriangle size={18} className="text-[var(--orange)]" /> Handmatig als betaald boeken?
              </p>
              <p className="t-subhead text-[var(--label-2)] mt-1.5">
                Doe dit alleen als de terminal <b>betaling geslaagd</b> toont, of als de klant
                los op de terminal heeft betaald.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Button size="lg" onClick={() => setBevestigHandmatig(false)}>Nee</Button>
              <Button size="lg" variant="success" onClick={onGeslaagd}>
                <Check size={20} strokeWidth={2.6} /> Ja, betaald
              </Button>
            </div>
          </div>
        ) : (
          <>
            {status === 'terminal_kiezen' ? (
              <div className="anim-rise w-full">
                <p className="t-overline px-1 mb-2">Betaalterminal</p>
                {terminals.length === 0 ? (
                  <div className="rounded-[18px] bg-[var(--fill-3)] py-8 text-center t-subhead text-[var(--label-3)]">
                    Geen terminals gevonden
                  </div>
                ) : (
                  <div className="rounded-[18px] bg-[var(--fill-3)] overflow-hidden divide-y divide-[var(--separator)]">
                    {terminals.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => void startBetaling(totaalInCents, t.id)}
                        className="w-full flex items-center gap-3 px-4 h-[68px] text-left hover:bg-[var(--fill-3)] active:bg-[var(--fill-2)] transition-colors"
                      >
                        <span className="w-10 h-10 rounded-[12px] grid place-items-center bg-[var(--accent)] text-white">
                          <CreditCard size={19} />
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="block t-headline text-[var(--label)] truncate">{t.description || t.brand || 'Terminal'}</span>
                          <span className="block t-footnote text-[var(--label-3)] truncate">{t.model ? `${t.model} · ` : ''}{t.id}</span>
                        </span>
                        <ChevronRight size={18} className="text-[var(--label-4)]" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="w-full flex flex-col items-center text-center">
                {/* Status-icoon met ademende ring tijdens wachten */}
                <div className="relative w-[88px] h-[88px] grid place-items-center">
                  {isWachten && (
                    <span className="absolute inset-0 rounded-full animate-ping" style={{ background: 'var(--accent-tint-2)', animationDuration: '1.8s' }} />
                  )}
                  <span
                    key={status}
                    className="anim-pop relative w-[72px] h-[72px] rounded-full grid place-items-center text-white"
                    style={{ background: isLaden ? 'var(--fill)' : kleur }}
                  >
                    {status === 'geslaagd' && <Check size={36} strokeWidth={2.8} />}
                    {isFout && (status === 'fout' ? <WifiOff size={32} /> : <X size={36} strokeWidth={2.8} />)}
                    {isLaden && <Loader2 size={30} className="animate-spin text-[var(--label-2)]" />}
                    {isWachten && <CreditCard size={32} />}
                  </span>
                </div>

                <p className="t-title2 mt-4" style={{ color: isFout ? 'var(--red)' : status === 'geslaagd' ? 'var(--green)' : 'var(--label)' }}>
                  {statusLabel[status]}
                </p>
                {isWachten && <p className="t-callout text-[var(--label-2)] mt-1">Vraag de klant de kaart aan te bieden</p>}
                {foutmelding && <p className="t-subhead text-[var(--red)] mt-2 max-w-sm">{foutmelding}</p>}
                {isWachten && verbindingWeg && (
                  <p className="t-footnote mt-3 px-3 py-2 rounded-[10px] bg-[var(--orange-tint)] text-[var(--orange)] font-medium">
                    Verbinding hapert — status wordt opnieuw opgevraagd. Kijk ook op de terminal.
                  </p>
                )}
                {IS_TEST_MODUS && testUrl && isWachten && (
                  <a href={testUrl} target="_blank" rel="noreferrer" className="t-footnote mt-3 underline text-[var(--accent-text)]">
                    Testmodus: betaalstatus wijzigen
                  </a>
                )}
              </div>
            )}

            {isWachten && (
              <Button size="lg" full variant="destructive-tinted" onClick={() => void annuleren()}>
                <X size={20} strokeWidth={2.4} /> Annuleren
              </Button>
            )}

            {isFout && (
              <div className="grid grid-cols-2 gap-3 w-full">
                <Button size="lg" onClick={() => { opnieuw(); onTerug() }}>
                  <ChevronLeft size={20} /> Andere methode
                </Button>
                <Button size="lg" variant="primary" onClick={opnieuw}>
                  <RotateCw size={18} /> Opnieuw
                </Button>
              </div>
            )}

            {/* Vangnet: altijd mogelijk zodra er iets misgaat of we wachten */}
            {(isWachten || isFout) && (
              <button
                type="button"
                onClick={() => setBevestigHandmatig(true)}
                className="t-subhead font-medium text-[var(--accent-text)] hover:underline -mt-2"
              >
                Terminal zegt betaald? Handmatig afronden
              </button>
            )}
          </>
        )}
      </div>
    </>
  )
}

// ─── bon: geslaagd + afdrukken met aftelring ─────────────────────────────────

const COUNTDOWN_SECONDEN = 10

export type KeukenStatus = { soort: 'geen' } | { soort: 'bezig' } | { soort: 'ok' } | { soort: 'fout'; fout: string }

function BonScherm({
  bon, keuken, onKeukenOpnieuw, onSluiten,
}: {
  bon: BonData
  keuken: KeukenStatus
  onKeukenOpnieuw: () => void
  onSluiten: () => void
}) {
  const [countdown, setCountdown] = useState(COUNTDOWN_SECONDEN)
  const [klantbonBezig, setKlantbonBezig] = useState(false)
  const onSluitenRef = useRef(onSluiten)
  useEffect(() => { onSluitenRef.current = onSluiten })

  // Aftellen — sluit automatisch bij 0. Gepauzeerd zolang de keukenbon mislukt
  // is: dat moet de kassier gezien (en opgelost) hebben.
  const keukenFout = keuken.soort === 'fout'
  useEffect(() => {
    if (keukenFout) return
    const interval = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) {
          clearInterval(interval)
          onSluitenRef.current()
          return 0
        }
        return c - 1
      })
    }, 1000)
    return () => clearInterval(interval)
  }, [keukenFout])

  const afdrukkenRef = useRef<() => void>(() => {})
  afdrukkenRef.current = async () => {
    if (klantbonBezig) return
    if (!kanPrinten()) {
      window.print()
      setTimeout(() => onSluitenRef.current(), 400)
      return
    }
    setKlantbonBezig(true)
    const r = await printKlantbon(bon)
    setKlantbonBezig(false)
    if (!r.ok) toonMelding(`Klantbon niet geprint: ${r.fout ?? 'onbekende fout'}`, 'fout')
    if (keuken.soort !== 'fout') onSluitenRef.current()
  }

  // Enter = afdrukken, Escape = niet afdrukken
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Enter') { e.preventDefault(); void afdrukkenRef.current() }
      else if (e.key === 'Escape') onSluitenRef.current()
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  const R = 15
  const omtrek = 2 * Math.PI * R
  const voortgang = (countdown / COUNTDOWN_SECONDEN) * omtrek
  const wissel = bon.wisselgeldCents ?? 0

  return (
    <>
      <div className="px-6 pt-8 pb-4 flex flex-col items-center text-center shrink-0">
        <span className="anim-pop w-[76px] h-[76px] rounded-full grid place-items-center text-white bg-[var(--green-bright)]" style={{ boxShadow: '0 10px 28px rgba(52,199,89,0.35)' }}>
          <Check size={40} strokeWidth={3} />
        </span>
        <h2 className="t-title mt-4 text-[var(--label)]">Betaald</h2>
        <p className="t-callout text-[var(--label-3)] tabular-nums mt-0.5">{fmtEuro(bon.totaalNaKorting)}</p>

        <div className="mt-4 w-full grid gap-2.5" style={{ gridTemplateColumns: wissel > 0 ? '1fr 1fr' : '1fr' }}>
          {bon.bestelnummer != null && (
            <div className="anim-rise rounded-[18px] bg-[var(--fill-3)] py-3">
              <p className="t-overline">Bestelnummer · {bon.bestelType === 'hier' ? 'Hier eten' : 'Afhalen'}</p>
              <p className="tabular-nums font-bold text-[40px] leading-[46px] tracking-[-0.03em] text-[var(--label)]">{bon.bestelnummer}</p>
            </div>
          )}
          {wissel > 0 && (
            <div className="anim-rise rounded-[18px] bg-[var(--green-tint)] py-3">
              <p className="t-overline">Wisselgeld teruggeven</p>
              <p className="tabular-nums font-bold text-[40px] leading-[46px] tracking-[-0.03em] text-[var(--green)]">{fmt(wissel)}</p>
            </div>
          )}
        </div>

        {keuken.soort !== 'geen' && (
          <div
            className="anim-rise mt-2.5 w-full flex items-center gap-3 rounded-[16px] px-4 py-3 text-left"
            style={{ background: keuken.soort === 'fout' ? 'var(--orange-tint)' : 'var(--fill-3)' }}
          >
            <span
              className="w-9 h-9 rounded-full grid place-items-center text-white shrink-0"
              style={{ background: keuken.soort === 'fout' ? 'var(--orange)' : keuken.soort === 'ok' ? 'var(--green-bright)' : 'var(--fill)' }}
            >
              {keuken.soort === 'bezig' ? <Loader2 size={17} className="animate-spin text-[var(--label-2)]" /> : keuken.soort === 'ok' ? <Check size={18} strokeWidth={2.8} /> : <ChefHat size={18} />}
            </span>
            <span className="flex-1 min-w-0">
              <span className="block t-subhead font-semibold text-[var(--label)]">
                {keuken.soort === 'bezig' ? 'Keukenbon printen…' : keuken.soort === 'ok' ? 'Keukenbon geprint' : 'Keukenbon niet geprint'}
              </span>
              {keuken.soort === 'fout' && <span className="block t-footnote text-[var(--label-2)] truncate">{keuken.fout}</span>}
            </span>
            {keuken.soort === 'fout' && (
              <Button size="sm" variant="primary" onClick={onKeukenOpnieuw}><RotateCw size={14} /> Opnieuw</Button>
            )}
          </div>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto scroll-thin px-6">
        <div className="rounded-[16px] bg-white p-4 border border-[var(--separator)] max-h-[30vh] overflow-y-auto scroll-thin">
          <BonView bon={bon} />
        </div>
      </div>

      <div className="p-6 pt-4 shrink-0">
        <div className="flex items-center justify-center gap-2 mb-3 t-subhead text-[var(--label-3)]">
          {!keukenFout && (
            <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden>
              <circle cx="17" cy="17" r={R} fill="none" stroke="var(--fill)" strokeWidth="3" />
              <circle
                cx="17" cy="17" r={R} fill="none" stroke="var(--accent)" strokeWidth="3"
                strokeDasharray={`${voortgang} ${omtrek}`} strokeLinecap="round" transform="rotate(-90 17 17)"
                style={{ transition: 'stroke-dasharray 1s linear' }}
              />
              <text x="17" y="17" textAnchor="middle" dominantBaseline="central" fontSize="12" fontWeight="600" fill="var(--label-2)">{countdown}</text>
            </svg>
          )}
          Bon afdrukken voor de klant?
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Button size="xl" onClick={onSluiten}>{keukenFout ? 'Sluiten' : 'Nee'}</Button>
          <Button size="xl" variant="primary" disabled={klantbonBezig} onClick={() => void afdrukkenRef.current()}>
            {klantbonBezig ? <Loader2 size={22} className="animate-spin" /> : <Printer size={22} />} Afdrukken
          </Button>
        </div>
      </div>
    </>
  )
}

// ─── hoofdmodal ───────────────────────────────────────────────────────────────

export function BetalingModal() {
  const { isOpen, sluitModal } = useBetalingStore()
  const { items, totaal, leegmaken } = useCartStore()
  const { voegTransactieToe } = useTransactieStore()
  const { kortingen } = useKortingStore()
  const { medewerkers, activeMedewerkerId } = usePersoneelStore()
  const currentStoreId = useAppStore((s) => s.currentStoreId)

  const [scherm, setScherm] = useState<Scherm>('methode')
  const [bonData, setBonData] = useState<BonData | null>(null)
  const [splitsContant, setSplitsContant] = useState(0)
  const [keuken, setKeuken] = useState<KeukenStatus>({ soort: 'geen' })
  const keukenDataRef = useRef<KeukenbonData | null>(null)

  const totaalBedrag = totaal()

  const { regels: kortingRegels, totaal: kortingBedrag } = useMemo(
    () => berekenKortingen(items, kortingen),
    [items, kortingen]
  )

  const nettoBedrag = Math.max(0, totaalBedrag - kortingBedrag)
  const nettoInCents = Math.round(nettoBedrag * 100)
  const geboektRef = useRef(false)

  if (!isOpen) return null

  function sluiten() {
    geboektRef.current = false
    keukenDataRef.current = null
    setScherm('methode')
    setBonData(null)
    setSplitsContant(0)
    setKeuken({ soort: 'geen' })
    sluitModal()
  }

  /** Keukenbon printen; mislukt het, dan blijft hij op het bonscherm staan met "Opnieuw" */
  function keukenPrinten() {
    const data = keukenDataRef.current
    if (!data) return
    setKeuken({ soort: 'bezig' })
    void printKeukenbon(data).then((r) => {
      // Modal intussen gesloten of een volgende bestelling: niets meer bijwerken
      if (keukenDataRef.current !== data) {
        if (!r.ok) toonMelding(`Keukenbon nr. ${data.bestelnummer} niet geprint: ${r.fout ?? 'onbekende fout'}`, 'fout')
        return
      }
      setKeuken(r.ok ? { soort: 'ok' } : { soort: 'fout', fout: r.fout ?? 'Onbekende printerfout' })
    })
  }

  function slaagBetaling(
    methode: Betaalmethode,
    opties: { betaaldCents?: number; contantCents?: number; pinCents?: number } = {},
  ) {
    const { betaaldCents, contantCents, pinCents } = opties
    // Nooit twee keer boeken (bijv. dubbele tik of status + handmatig tegelijk)
    if (geboektRef.current || items.length === 0) return
    geboektRef.current = true
    const bestelnummer = volgendBestelnummer()
    const bestelType = useCartStore.getState().bestelType
    const naarKeuken = heeftKeukenbon(items)
    const keukenRegels = naarKeuken ? keukenRegelsUitCart(items) : []
    const btwTotaal = items.reduce((sum, item) => {
      const bruto = item.product.prijs * item.aantal
      const factor = item.product.btw / 100
      return sum + Math.round(((bruto * factor) / (1 + factor)) * 100) / 100
    }, 0)
    const btwNaKorting =
      totaalBedrag > 0 ? btwTotaal * (nettoBedrag / totaalBedrag) : 0

    const activeMedewerker = medewerkers.find((m) => m.id === activeMedewerkerId)

    // Compute per-item discount so receipt lines show the discounted unit price
    const itemKortingMap = berekenItemKortingMap(items, kortingen)

    const regels = items.map((item) => {
      const kortingVoorItem = itemKortingMap.get(item.product.id) ?? 0
      const brutoLijn = item.product.prijs * item.aantal
      const nettoLijn = Math.max(0, brutoLijn - kortingVoorItem)
      const eenheidsprijs = item.aantal > 0
        ? parseFloat((nettoLijn / item.aantal).toFixed(4))
        : item.product.prijs

      // Bouw sub-regels voor variatie en extras (alleen voor weergave op de bon)
      const subRegels: { naam: string; prijs: number }[] = []
      if (item.geselecteerdeVariatie) {
        subRegels.push({ naam: item.geselecteerdeVariatie.naam, prijs: item.geselecteerdeVariatie.prijs })
      }
      for (const e of item.geselecteerdeExtras ?? []) {
        subRegels.push({ naam: `+ ${e.naam}`, prijs: e.meerprijs })
      }

      return {
        naam: item.product.naam,
        categorie: item.product.categorie ?? 'Overig',
        aantal: item.aantal,
        prijs: eenheidsprijs,
        ...(subRegels.length > 0 ? { subRegels } : {}),
      }
    })

    const transactie: Transactie = {
      id: crypto.randomUUID(),
      tijdstip: new Date().toISOString(),
      regels,
      totaal: nettoBedrag,
      btw: parseFloat(btwNaKorting.toFixed(2)),
      betaalmethode: methode,
      medewerker: activeMedewerker?.naam.split(' ')[0],
      storeId: currentStoreId ?? undefined,
      employeeId: activeMedewerkerId ?? undefined,
      betaaldCents: betaaldCents,
      wisselgeldCents: betaaldCents != null ? betaaldCents - nettoInCents : undefined,
      bestelnummer,
      bestelType,
      contantCents,
      pinCents,
    }

    // Eerst boeken (outbox), dan pas printen: een printer mag een verkoop nooit tegenhouden
    voegTransactieToe(transactie)
    leegmaken()

    const s = useInstellingenStore.getState()
    if (kanPrinten() && s.kassaladeAuto && (methode === 'contant' || (methode === 'gesplitst' && (contantCents ?? 0) > 0))) {
      void openLade().then((r) => { if (!r.ok) toonMelding(`Kassalade niet geopend: ${r.fout ?? 'printerfout'}`, 'fout') })
    }
    if (naarKeuken && kanPrinten()) {
      keukenDataRef.current = {
        bestelnummer,
        bestelType,
        tijdstip: transactie.tijdstip,
        medewerker: transactie.medewerker,
        regels: keukenRegels,
      }
      keukenPrinten()
    } else if (naarKeuken) {
      // Wel keukenproducten, maar (nog) geen printer ingesteld op deze kassa
      setKeuken({ soort: 'fout', fout: 'Geen bonprinter ingesteld (Instellingen → Kassa & betalen)' })
    }

    const bon: BonData = {
      transactieId: transactie.id,
      tijdstip: transactie.tijdstip,
      regels: transactie.regels,
      kortingRegels,
      totaalVoorKorting: totaalBedrag,
      totaalNaKorting: nettoBedrag,
      btw: transactie.btw,
      betaalmethode: methode,
      betaaldCents,
      wisselgeldCents:
        betaaldCents != null ? betaaldCents - nettoInCents : undefined,
      // Only show first name on the receipt
      medewerker: activeMedewerker?.naam.split(' ')[0],
      bestelnummer,
      bestelType,
      contantCents,
      pinCents,
    }

    setBonData(bon)
    setScherm('bon')
  }

  // Alleen op het keuzescherm sluiten klik-ernaast en Escape: tijdens pinnen zou
  // dat de betaling uit beeld halen terwijl de terminal nog wacht.
  return (
    <Sheet onClose={sluiten} dismissable={scherm === 'methode'} width={480} label="Afrekenen">
      <div key={scherm} className="anim-slide flex flex-col min-h-0 flex-1">
        {scherm === 'methode' && (
          <MethodeKeuze totaal={totaalBedrag} kortingBedrag={kortingBedrag} onKies={setScherm} onSluiten={sluiten} />
        )}
        {scherm === 'contant' && (
          <ContantBetaling
            totaalInCents={nettoInCents}
            onBevestig={(betaaldCents) => slaagBetaling('contant', { betaaldCents })}
            onTerug={() => setScherm('methode')}
          />
        )}
        {scherm === 'pin' && (
          <TerminalBetaling
            totaalInCents={nettoInCents}
            label="Pinnen"
            onGeslaagd={() => slaagBetaling('pin')}
            onTerug={() => setScherm('methode')}
          />
        )}
        {scherm === 'splits' && (
          <SplitsBetaling
            totaalInCents={nettoInCents}
            contantCents={splitsContant}
            setContantCents={setSplitsContant}
            onVerder={() => setScherm('splits-pin')}
            onTerug={() => { setSplitsContant(0); setScherm('methode') }}
          />
        )}
        {scherm === 'splits-pin' && (
          <TerminalBetaling
            totaalInCents={nettoInCents - splitsContant}
            label="Splitsen · rest pinnen"
            notitie={<>Contant ontvangen: <b className="tabular-nums text-[var(--green)]">{fmt(splitsContant)}</b></>}
            onGeslaagd={() => slaagBetaling('gesplitst', { contantCents: splitsContant, pinCents: nettoInCents - splitsContant })}
            onTerug={() => setScherm('splits')}
          />
        )}
        {scherm === 'cadeaubon' && (
          <TerminalBetaling
            totaalInCents={nettoInCents}
            label="Cadeaubon"
            onGeslaagd={() => slaagBetaling('cadeaubon')}
            onTerug={() => setScherm('methode')}
          />
        )}
        {scherm === 'bon' && bonData && (
          <BonScherm bon={bonData} keuken={keuken} onKeukenOpnieuw={keukenPrinten} onSluiten={sluiten} />
        )}
      </div>
    </Sheet>
  )
}
