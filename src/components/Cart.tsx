import { useEffect, useMemo, useState } from 'react'
import { Trash2, ShoppingBag, Tag, PauseCircle, Check, UtensilsCrossed } from 'lucide-react'
import { useCartStore } from '../store/useCartStore'
import { useBetalingStore } from '../store/useBetalingStore'
import { useKortingStore } from '../store/useKortingStore'
import { usePersoneelStore } from '../store/usePersoneelStore'
import { useBewaardWinkelwagenStore } from '../store/useBewaardWinkelwagenStore'
import { berekenKortingen, berekenItemKortingMap } from '../utils/kortingBerekening'
import { Numpad } from './Numpad'
import { Avatar, Button, Segmented, fmtEuro } from './ui'

const fmtGram = (grams: number) => `${Math.round(grams)} g`

export function Cart() {
  const { items, verwijder, updateAantal, selecteer, leegmaken, totaal, geselecteerdId, bestelType, zetBestelType } = useCartStore()
  const openModal = useBetalingStore((s) => s.openModal)
  const kortingen = useKortingStore((s) => s.kortingen)
  const { medewerkers, activeMedewerkerId } = usePersoneelStore()
  const bewaar = useBewaardWinkelwagenStore((s) => s.bewaar)
  const medewerker = medewerkers.find((m) => m.id === activeMedewerkerId) ?? null

  // ── totalen ─────────────────────────────────────────────────────────────────
  const totaalBedrag = totaal()
  const { regels: kortingRegels, totaal: kortingBedrag } = useMemo(() => berekenKortingen(items, kortingen), [items, kortingen])
  const nettoBedrag = Math.max(0, totaalBedrag - kortingBedrag)
  const itemKortingMap = useMemo(() => berekenItemKortingMap(items, kortingen), [items, kortingen])
  const btw = useMemo(() => {
    let b9 = 0, b21 = 0
    for (const i of items) {
      const bruto = i.product.prijs * i.aantal
      if (i.product.btw === 9) b9 += bruto * (9 / 109)
      if (i.product.btw === 21) b21 += bruto * (21 / 121)
    }
    return { b9, b21 }
  }, [items])

  // ── numpad ──────────────────────────────────────────────────────────────────
  const geselecteerdItem = items.find((i) => i.product.id === geselecteerdId) ?? null
  const isKgProduct = geselecteerdItem?.product.prijsType === 'kg'

  // Buffer = ruwe invoer: stuks, of grammen bij kg-producten
  const [buffer, setBuffer] = useState('')
  useEffect(() => { setBuffer('') }, [geselecteerdId])

  function handleNumpad(key: string) {
    if (!geselecteerdId) return
    if (key === 'C') { updateAantal(geselecteerdId, 0); setBuffer(''); return }
    if (key === '←') {
      const nb = buffer.slice(0, -1)
      setBuffer(nb)
      const raw = nb === '' ? 0 : parseInt(nb)
      updateAantal(geselecteerdId, isKgProduct ? raw / 1000 : raw)
      return
    }
    const nb = buffer === '' ? key : buffer + key
    if (parseInt(nb) > (isKgProduct ? 99999 : 999)) return
    setBuffer(nb)
    const raw = parseInt(nb)
    updateAantal(geselecteerdId, isKgProduct ? raw / 1000 : raw)
  }

  function displayAantal(productId: string, aantal: number, isKg: boolean): string {
    if (productId === geselecteerdId && buffer !== '') return isKg ? fmtGram(parseInt(buffer)) : buffer
    return isKg ? fmtGram(aantal * 1000) : String(aantal)
  }

  // ── acties ──────────────────────────────────────────────────────────────────
  const [geparkeerd, setGeparkeerd] = useState(false)
  async function parkeer() {
    const ok = await bewaar(items, activeMedewerkerId, medewerker?.naam ?? null)
    if (!ok) return
    leegmaken()
    setGeparkeerd(true)
    setTimeout(() => setGeparkeerd(false), 2000)
  }

  const [bevestigLeeg, setBevestigLeeg] = useState(false)
  useEffect(() => {
    if (!bevestigLeeg) return
    const t = setTimeout(() => setBevestigLeeg(false), 3000)
    return () => clearTimeout(t)
  }, [bevestigLeeg])

  const heeftItems = items.length > 0
  const aantalStuks = items.reduce((s, i) => s + (i.product.prijsType === 'kg' ? 1 : i.aantal), 0)

  return (
    <aside
      className="w-[392px] xl:w-[420px] flex flex-col shrink-0 bg-[var(--surface)]"
      style={{ boxShadow: '-0.5px 0 0 var(--separator)' }}
      aria-label="Bestelling"
    >
      {/* ── Kop ── */}
      <header className="px-5 pt-5 pb-3 flex items-center gap-3 shrink-0">
        <div className="flex-1 min-w-0">
          <h2 className="t-title2 text-[var(--label)]">Bestelling</h2>
          <p className="t-footnote text-[var(--label-3)] mt-0.5 tabular-nums">
            {heeftItems ? `${aantalStuks} ${aantalStuks === 1 ? 'artikel' : 'artikelen'}` : 'Leeg'}
          </p>
        </div>
        {medewerker && (
          <span className="flex items-center gap-2 h-9 pl-1 pr-3 rounded-full bg-[var(--fill-3)]">
            <Avatar naam={medewerker.naam} initialen={medewerker.initialen} kleur={medewerker.kleur} size={28} />
            <span className="t-footnote font-semibold text-[var(--label)]">{medewerker.naam.split(' ')[0]}</span>
          </span>
        )}
      </header>

      {/* ── Regels ── */}
      <div className="flex-1 overflow-y-auto scroll-thin px-3 min-h-0">
        {!heeftItems ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-8 anim-rise">
            <div className="w-16 h-16 rounded-[20px] grid place-items-center bg-[var(--fill-3)] text-[var(--label-3)] mb-4">
              {geparkeerd ? <Check size={28} className="text-[var(--green)] anim-pop" /> : <ShoppingBag size={28} />}
            </div>
            <p className="t-headline text-[var(--label)]">{geparkeerd ? 'Bestelling geparkeerd' : 'Nog niets toegevoegd'}</p>
            <p className="t-subhead text-[var(--label-3)] mt-1">
              {geparkeerd ? 'Terug te vinden onder Bewaarde bestellingen.' : 'Tik op een product om te beginnen.'}
            </p>
          </div>
        ) : (
          <ul className="py-1 space-y-0.5">
            {items.map((item) => {
              const isSelected = item.product.id === geselecteerdId
              const isKg = item.product.prijsType === 'kg'
              const itemKorting = itemKortingMap.get(item.product.id) ?? 0
              const heeftKorting = itemKorting > 0.005
              const bruto = item.product.prijs * item.aantal
              return (
                <li key={item.product.id} className="anim-slide">
                  <button
                    onClick={() => selecteer(isSelected ? null : item.product.id)}
                    aria-pressed={isSelected}
                    className={`press-sm press w-full flex items-start gap-3 rounded-[14px] px-3 py-3 text-left ${
                      isSelected ? 'bg-[var(--accent-tint)]' : 'hover:bg-[var(--fill-3)]'
                    }`}
                  >
                    <span
                      className={`shrink-0 min-w-[40px] h-8 px-2 rounded-[10px] grid place-items-center text-[15px] font-bold tabular-nums transition-colors ${
                        isSelected ? 'bg-[var(--accent)] text-white' : 'bg-[var(--fill-2)] text-[var(--label)]'
                      }`}
                    >
                      {displayAantal(item.product.id, item.aantal, isKg)}
                    </span>

                    <span className="flex-1 min-w-0 pt-[5px]">
                      <span className="block t-headline text-[var(--label)] truncate">{item.product.naam}</span>
                      {(item.geselecteerdeVariatie || (item.geselecteerdeExtras?.length ?? 0) > 0 || isKg) && (
                        <span className="block t-footnote text-[var(--label-3)] mt-0.5">
                          {[
                            item.geselecteerdeVariatie?.naam,
                            ...(item.geselecteerdeExtras ?? []).map((e) => `+ ${e.naam}`),
                            isKg ? `${fmtEuro(item.product.prijs)}/kg` : null,
                          ].filter(Boolean).join(' · ')}
                        </span>
                      )}
                    </span>

                    <span className="shrink-0 text-right pt-[5px]">
                      {heeftKorting && (
                        <span className="block t-caption text-[var(--label-3)] line-through tabular-nums">{fmtEuro(bruto)}</span>
                      )}
                      <span className={`block t-headline tabular-nums ${heeftKorting ? 'text-[var(--green)]' : 'text-[var(--label)]'}`}>
                        {fmtEuro(heeftKorting ? bruto - itemKorting : bruto)}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {/* ── Aantal aanpassen (alleen als een regel geselecteerd is) ── */}
      {geselecteerdItem && (
        <div className="anim-rise mx-3 mb-2 p-3 rounded-[18px] bg-[var(--surface-2)] shrink-0" style={{ boxShadow: '0 0 0 0.5px var(--separator)' }}>
          <div className="flex items-center gap-3 px-1 pb-3">
            <div className="flex-1 min-w-0">
              <p className="t-overline">{isKgProduct ? 'Gewicht in gram' : 'Aantal'}</p>
              <p className="t-subhead font-semibold text-[var(--label)] truncate">{geselecteerdItem.product.naam}</p>
            </div>
            <span className="text-[28px] font-bold tabular-nums text-[var(--label)] leading-none">
              {displayAantal(geselecteerdItem.product.id, geselecteerdItem.aantal, isKgProduct)}
            </span>
            <button
              onClick={() => verwijder(geselecteerdItem.product.id)}
              aria-label="Regel verwijderen"
              className="press w-10 h-10 rounded-full grid place-items-center bg-[var(--red-tint)] text-[var(--red)]"
            >
              <Trash2 size={18} />
            </button>
          </div>
          <Numpad onKey={handleNumpad} mode={isKgProduct ? 'kg' : 'stuk'} />
          <Button variant="plain" size="md" full className="mt-1.5" onClick={() => selecteer(null)}>Gereed</Button>
        </div>
      )}

      {/* ── Totalen ── */}
      {heeftItems && (
        <div className="px-5 pt-2 pb-1 shrink-0 space-y-1.5" style={{ boxShadow: '0 -0.5px 0 var(--separator)' }}>
          {!geselecteerdItem && (
            <>
              <div className="flex justify-between t-subhead pt-2">
                <span className="text-[var(--label-2)]">Subtotaal</span>
                <span className="tabular-nums text-[var(--label-2)]">{fmtEuro(totaalBedrag)}</span>
              </div>
              {kortingRegels.map((k) => (
                <div key={k.kortingId} className="flex justify-between t-subhead">
                  <span className="flex items-center gap-1.5 text-[var(--green)] font-medium"><Tag size={13} />{k.naam}</span>
                  <span className="tabular-nums font-semibold text-[var(--green)]">− {fmtEuro(k.bedrag)}</span>
                </div>
              ))}
              {(btw.b9 > 0.005 || btw.b21 > 0.005) && (
                <div className="flex justify-between t-footnote text-[var(--label-3)]">
                  <span>Waarvan btw{btw.b9 > 0.005 && btw.b21 > 0.005 ? ' (9% + 21%)' : btw.b9 > 0.005 ? ' 9%' : ' 21%'}</span>
                  <span className="tabular-nums">{fmtEuro(btw.b9 + btw.b21)}</span>
                </div>
              )}
            </>
          )}
          <div className="flex justify-between items-baseline pt-1.5">
            <span className="t-headline text-[var(--label)]">Totaal</span>
            <span key={nettoBedrag.toFixed(2)} className="anim-pop text-[30px] leading-9 font-bold tracking-[-0.02em] tabular-nums text-[var(--label)]">
              {fmtEuro(nettoBedrag)}
            </span>
          </div>
        </div>
      )}

      {/* ── Afhalen / hier eten (komt op de keukenbon) ── */}
      {heeftItems && (
        <div className="px-4 pt-3 shrink-0">
          <Segmented
            size="lg"
            value={bestelType}
            onChange={zetBestelType}
            options={[
              { value: 'afhalen', label: <span className="inline-flex items-center gap-1.5"><ShoppingBag size={15} /> Afhalen</span> },
              { value: 'hier', label: <span className="inline-flex items-center gap-1.5"><UtensilsCrossed size={15} /> Hier eten</span> },
            ]}
          />
        </div>
      )}

      {/* ── Acties ── */}
      <div className="px-4 pb-4 pt-3 shrink-0 flex gap-2">
        {heeftItems && (
          <>
            <button
              onClick={() => (bevestigLeeg ? (leegmaken(), setBevestigLeeg(false)) : setBevestigLeeg(true))}
              aria-label={bevestigLeeg ? 'Bevestig leegmaken' : 'Bestelling leegmaken'}
              title="Leegmaken"
              className={`press h-[68px] rounded-[18px] grid place-items-center font-semibold text-[13px] transition-all ${
                bevestigLeeg ? 'w-[96px] bg-[var(--red-bright)] text-white' : 'w-[60px] bg-[var(--red-tint)] text-[var(--red)]'
              }`}
            >
              {bevestigLeeg ? 'Zeker?' : <Trash2 size={22} />}
            </button>
            <button
              onClick={() => void parkeer()}
              aria-label="Bestelling parkeren"
              title="Parkeren"
              className="press w-[60px] h-[68px] rounded-[18px] grid place-items-center bg-[var(--fill-2)] text-[var(--label)]"
            >
              <PauseCircle size={24} />
            </button>
          </>
        )}
        <Button variant="success" size="xl" className="flex-1" disabled={!heeftItems} onClick={openModal}>
          <span>Afrekenen</span>
        </Button>
      </div>
    </aside>
  )
}
