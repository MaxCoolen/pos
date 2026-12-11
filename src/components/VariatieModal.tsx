import { useState } from 'react'
import { Check } from 'lucide-react'
import { Sheet, SheetHeader, Button, fmtEuro } from './ui'
import type { Product, ProductVariatie, ProductExtra } from '../types'

interface Props {
  product: Product
  onToevoegen: (virtueelProduct: Product, variatie: ProductVariatie | null, extras: ProductExtra[]) => void
  onSluiten: () => void
}


/**
 * Bouwt het "virtuele" product voor in de cart.
 * - ID is een samengestelde sleutel zodat hetzelfde product met andere variaties
 *   als aparte cartregels telt.
 * - prijs = volledige effectieve prijs (variatie.prijs + extras.meerprijs)
 * - naam = alleen de basisproductnaam (variatie/extras worden apart getoond)
 */
function bouwVirtueelProduct(
  product: Product,
  variatie: ProductVariatie | null,
  extras: ProductExtra[],
): Product {
  // Effectieve eenheidsprijs: variatie.prijs is de VOLLEDIGE prijs (niet meerprijs)
  const basisPrijs = variatie ? variatie.prijs : product.prijs
  const extrasPrijs = extras.reduce((s, e) => s + e.meerprijs, 0)

  // Samengesteld ID voor uniekheid per variatie-combinatie in de cart
  const extraIds = extras.map((e) => e.id).sort().join(',')
  const cartKey = `${product.id}__${variatie?.id ?? ''}__${extraIds}`

  return {
    ...product,
    id: cartKey,
    naam: product.naam,       // originele naam; variatie/extras worden apart weergegeven
    prijs: basisPrijs + extrasPrijs,
    variaties: undefined,
    extras: undefined,
  }
}

export function VariatieModal({ product, onToevoegen, onSluiten }: Props) {
  const heeftVariaties = (product.variaties?.length ?? 0) > 0
  const heeftExtras = (product.extras?.length ?? 0) > 0

  const [gekozenVariatieId, setGekozenVariatieId] = useState<string | null>(
    heeftVariaties ? null : '__geen__',
  )
  const [gekozenExtraIds, setGekozenExtraIds] = useState<Set<string>>(new Set())

  const gekozenVariatie =
    product.variaties?.find((v) => v.id === gekozenVariatieId) ?? null
  const gekozenExtras =
    product.extras?.filter((e) => gekozenExtraIds.has(e.id)) ?? []

  // Effectieve prijs: variatie.prijs is de volledige prijs (niet bovenop basisprijs)
  const effectievePrijs =
    (gekozenVariatie ? gekozenVariatie.prijs : product.prijs) +
    gekozenExtras.reduce((s, e) => s + e.meerprijs, 0)

  const kanToevoegen = !heeftVariaties || gekozenVariatieId !== null

  function toggleExtra(id: string) {
    setGekozenExtraIds((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  function handleToevoegen() {
    if (!kanToevoegen) return
    const virtueel = bouwVirtueelProduct(product, gekozenVariatie, gekozenExtras)
    onToevoegen(virtueel, gekozenVariatie, gekozenExtras)
    onSluiten()
  }

  return (
    <Sheet onClose={onSluiten} width={460} label={product.naam}>
      <SheetHeader title={product.naam} subtitle={heeftVariaties ? 'Kies een optie' : fmtEuro(product.prijs)} onClose={onSluiten} />

      <div className="px-6 pb-2 space-y-6 overflow-y-auto scroll-thin">
        {heeftVariaties && (
          <div>
            <p className="t-overline mb-2">Optie</p>
            <div className="card overflow-hidden divide-y divide-[var(--separator)]" style={{ boxShadow: '0 0 0 0.5px var(--separator)' }}>
              {product.variaties!.map((v) => {
                const isActief = gekozenVariatieId === v.id
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setGekozenVariatieId(v.id)}
                    aria-pressed={isActief}
                    className={`w-full flex items-center gap-3 px-4 min-h-[60px] text-left transition-colors ${isActief ? 'bg-[var(--accent-tint)]' : 'hover:bg-[var(--fill-3)]'}`}
                  >
                    <span className={`w-6 h-6 rounded-full grid place-items-center shrink-0 transition-colors ${isActief ? 'bg-[var(--accent)]' : ''}`}
                      style={isActief ? undefined : { boxShadow: 'inset 0 0 0 2px var(--label-4)' }}>
                      {isActief && <Check size={14} strokeWidth={3.2} className="text-white anim-pop" />}
                    </span>
                    <span className="flex-1 t-headline text-[var(--label)]">{v.naam}</span>
                    <span className="t-callout font-semibold tabular-nums text-[var(--label-2)]">{fmtEuro(v.prijs)}</span>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {heeftExtras && (
          <div>
            <p className="t-overline mb-2">Extra's</p>
            <div className="card overflow-hidden divide-y divide-[var(--separator)]" style={{ boxShadow: '0 0 0 0.5px var(--separator)' }}>
              {product.extras!.map((e) => {
                const isActief = gekozenExtraIds.has(e.id)
                return (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => toggleExtra(e.id)}
                    aria-pressed={isActief}
                    className={`w-full flex items-center gap-3 px-4 min-h-[60px] text-left transition-colors ${isActief ? 'bg-[var(--accent-tint)]' : 'hover:bg-[var(--fill-3)]'}`}
                  >
                    <span className={`w-6 h-6 rounded-[7px] grid place-items-center shrink-0 transition-colors ${isActief ? 'bg-[var(--accent)]' : ''}`}
                      style={isActief ? undefined : { boxShadow: 'inset 0 0 0 2px var(--label-4)' }}>
                      {isActief && <Check size={14} strokeWidth={3.2} className="text-white anim-pop" />}
                    </span>
                    <span className="flex-1 t-headline text-[var(--label)]">{e.naam}</span>
                    <span className="t-callout font-semibold tabular-nums text-[var(--label-2)]">
                      {e.meerprijs > 0 ? `+ ${fmtEuro(e.meerprijs)}` : 'Gratis'}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>

      <div className="px-6 pt-4 pb-6 shrink-0">
        <Button variant="primary" size="lg" full onClick={handleToevoegen} disabled={!kanToevoegen}>
          {kanToevoegen ? <>Toevoegen <span className="tabular-nums opacity-90">· {fmtEuro(effectievePrijs)}</span></> : 'Kies eerst een optie'}
        </Button>
      </div>
    </Sheet>
  )
}
