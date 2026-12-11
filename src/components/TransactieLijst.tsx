/**
 * Verkopenlijst (gegroepeerd per dag) + detail-sheet met bon, printen en
 * terugboeken. Gedeeld door Rapportages en de pagina Transacties.
 */
import { useMemo, useState } from 'react'
import {
  Printer, RotateCcw, Receipt, Banknote, CreditCard, Gift, ChevronRight, Loader2, ChefHat,
} from 'lucide-react'
import { useTransactieStore } from '../store/useTransactieStore'
import { toonMelding } from '../store/useMeldingStore'
import { BonView } from './BonView'
import { IS_KASSA } from '../lib/modus'
import { kanPrinten, printKeukenbon, printKlantbon } from '../lib/printer'
import { Badge, Button, EmptyState, Sheet, SheetHeader, fmtEuro } from './ui'
import type { Transactie, BonData } from '../types'

export const tijd = (iso: string) => new Date(iso).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })
export const datumLang = (d: Date) => d.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })

export function naarBon(t: Transactie): BonData {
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

export const METHODE: Record<string, { label: string; icon: typeof Banknote; tone: 'green' | 'accent' | 'orange' | 'gray' }> = {
  contant:   { label: 'Contant',   icon: Banknote,   tone: 'green' },
  pin:       { label: 'Pin',       icon: CreditCard, tone: 'accent' },
  cadeaubon: { label: 'Cadeaubon', icon: Gift,       tone: 'orange' },
  gesplitst: { label: 'Gesplitst', icon: CreditCard, tone: 'gray' },
}

// ─── transactie-detail ────────────────────────────────────────────────────────

export function TransactieSheet({ t, onSluit }: { t: Transactie; onSluit: () => void }) {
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

export function TransactieLijst({
  transacties, toonDagTotaal = true, ruim = false, leeg,
}: {
  transacties: Transactie[]
  /** Totaal per dag in de kop (Rapportages); uit op de pagina Transacties */
  toonDagTotaal?: boolean
  /** Producten over max. twee regels in plaats van één */
  ruim?: boolean
  leeg?: { titel: string; tekst: string }
}) {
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
    return <div className="card"><EmptyState icon={<Receipt size={28} />} title={leeg?.titel ?? 'Geen verkopen'} text={leeg?.tekst ?? 'In deze periode is nog niets verkocht.'} /></div>
  }

  return (
    <div className="space-y-6">
      {dagen.map((g) => (
        <section key={g.dag}>
          <div className="flex items-baseline justify-between px-4 mb-2">
            <h3 className="t-overline capitalize">{datumLang(g.datum)}</h3>
            {toonDagTotaal && <span className="t-footnote font-semibold tabular-nums text-[var(--label-2)]">{fmtEuro(g.totaal)}</span>}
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
                    <span className={`block t-subhead text-[var(--label)] ${ruim ? 'line-clamp-2' : 'truncate'}`}>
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
