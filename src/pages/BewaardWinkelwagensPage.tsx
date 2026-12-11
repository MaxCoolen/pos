import { useState } from 'react'
import { PauseCircle, Trash2, Play, Clock } from 'lucide-react'
import { useBewaardWinkelwagenStore, type BewaardWinkelwagen } from '../store/useBewaardWinkelwagenStore'
import { useCartStore } from '../store/useCartStore'
import { useAppStore } from '../store/useAppStore'
import { usePersoneelStore } from '../store/usePersoneelStore'
import { Avatar, Button, EmptyState, PageHeader, fmtEuro } from '../components/ui'

function formatMoment(iso: string) {
  const d = new Date(iso)
  const nu = new Date()
  const tijd = d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })
  if (d.toDateString() === nu.toDateString()) return tijd
  const gisteren = new Date(nu)
  gisteren.setDate(nu.getDate() - 1)
  if (d.toDateString() === gisteren.toDateString()) return `Gisteren ${tijd}`
  return `${d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })} ${tijd}`
}

function minutenGeleden(iso: string) {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (min < 1) return 'zojuist'
  if (min < 60) return `${min} min geleden`
  return null
}

const totaalVan = (b: BewaardWinkelwagen) => b.items.reduce((s, i) => s + i.product.prijs * i.aantal, 0)

function aantalTekst(i: BewaardWinkelwagen['items'][number]) {
  return i.product.prijsType === 'kg' ? `${Math.round(i.aantal * 1000)} g` : `${i.aantal}×`
}

export function BewaardWinkelwagensPage() {
  const { bewaarden, bewaar, herstel, verwijder } = useBewaardWinkelwagenStore()
  const huidigeItems = useCartStore((s) => s.items)
  const laadItems = useCartStore((s) => s.laadItems)
  const navigeerNaar = useAppStore((s) => s.navigeerNaar)
  const medewerkers = usePersoneelStore((s) => s.medewerkers)
  const activeMedewerkerId = usePersoneelStore((s) => s.activeMedewerkerId)
  const [bevestig, setBevestig] = useState<{ id: string; soort: 'wis' | 'wissel' } | null>(null)

  async function hervat(id: string) {
    // Staat er al iets in de bestelling? Dan eerst die parkeren — er gaat nooit iets verloren.
    if (huidigeItems.length > 0) {
      const actief = medewerkers.find((m) => m.id === activeMedewerkerId)
      const ok = await bewaar(huidigeItems, activeMedewerkerId, actief?.naam ?? null)
      if (!ok) return
    }
    const b = await herstel(id)
    if (!b) return
    laadItems(b.items)
    navigeerNaar('pos')
  }

  return (
    <div className="flex-1 overflow-y-auto scroll-thin bg-[var(--bg)]">
      <div className="max-w-[920px] mx-auto px-6 lg:px-10 py-8">
        <PageHeader
          title="Geparkeerd"
          subtitle={
            bewaarden.length === 0
              ? 'Geen open bestellingen'
              : `${bewaarden.length} open bestelling${bewaarden.length === 1 ? '' : 'en'} · ${fmtEuro(bewaarden.reduce((s, b) => s + totaalVan(b), 0))}`
          }
        />

        {bewaarden.length === 0 ? (
          <div className="card">
            <EmptyState
              icon={<PauseCircle size={30} />}
              title="Niets geparkeerd"
              text="Tik in de bestelling op Parkeren om een klant even te laten wachten en een volgende klant te helpen."
              action={<Button variant="tinted" onClick={() => navigeerNaar('pos')}>Naar de kassa</Button>}
            />
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {bewaarden.map((b, idx) => {
              const m = medewerkers.find((x) => x.id === b.medewerkerId)
              const geleden = minutenGeleden(b.tijdstip)
              const isBevestig = bevestig?.id === b.id
              return (
                <article
                  key={b.id}
                  className="card anim-rise flex flex-col overflow-hidden"
                  style={{ animationDelay: `${Math.min(idx, 8) * 35}ms` }}
                >
                  <div className="p-4 pb-3 flex items-center gap-3">
                    {m ? (
                      <Avatar naam={m.naam} initialen={m.initialen} kleur={m.kleur} size={36} />
                    ) : (
                      <span className="w-9 h-9 rounded-full grid place-items-center bg-[var(--fill-2)] text-[var(--label-3)]">
                        <PauseCircle size={18} />
                      </span>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="t-headline text-[var(--label)] truncate">{b.medewerkerNaam?.split(' ')[0] ?? 'Bestelling'}</p>
                      <p className="t-footnote text-[var(--label-3)] flex items-center gap-1">
                        <Clock size={12} /> {formatMoment(b.tijdstip)}{geleden ? ` · ${geleden}` : ''}
                      </p>
                    </div>
                    <p className="t-title2 tabular-nums text-[var(--label)]">{fmtEuro(totaalVan(b))}</p>
                  </div>

                  <ul className="px-4 pb-3 space-y-1 flex-1">
                    {b.items.slice(0, 4).map((i) => (
                      <li key={i.product.id} className="flex gap-2 t-subhead">
                        <span className="w-12 shrink-0 tabular-nums text-[var(--label-3)]">{aantalTekst(i)}</span>
                        <span className="truncate text-[var(--label)]">{i.product.naam}</span>
                      </li>
                    ))}
                    {b.items.length > 4 && (
                      <li className="t-footnote text-[var(--label-3)] pl-14">+ {b.items.length - 4} meer</li>
                    )}
                  </ul>

                  <div className="border-t border-[var(--separator)] p-3 flex gap-2">
                    {isBevestig && bevestig.soort === 'wis' ? (
                      <>
                        <Button className="flex-1" onClick={() => setBevestig(null)}>Annuleren</Button>
                        <Button className="flex-1" variant="destructive" onClick={() => { void verwijder(b.id); setBevestig(null) }}>
                          Verwijderen
                        </Button>
                      </>
                    ) : isBevestig && bevestig.soort === 'wissel' ? (
                      <div className="anim-rise w-full">
                        <p className="t-footnote text-[var(--label-2)] px-1 pb-2">
                          De huidige bestelling wordt eerst geparkeerd.
                        </p>
                        <div className="flex gap-2">
                          <Button className="flex-1" onClick={() => setBevestig(null)}>Annuleren</Button>
                          <Button className="flex-1" variant="primary" onClick={() => { setBevestig(null); void hervat(b.id) }}>
                            Wisselen
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <Button
                          variant="destructive-tinted"
                          aria-label="Verwijderen"
                          className="!px-0 w-11"
                          onClick={() => setBevestig({ id: b.id, soort: 'wis' })}
                        >
                          <Trash2 size={18} />
                        </Button>
                        <Button
                          variant="primary"
                          className="flex-1"
                          onClick={() => (huidigeItems.length > 0 ? setBevestig({ id: b.id, soort: 'wissel' }) : void hervat(b.id))}
                        >
                          <Play size={16} fill="currentColor" /> Hervatten
                        </Button>
                      </>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
