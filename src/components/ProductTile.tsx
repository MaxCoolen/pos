import { ChevronRight } from 'lucide-react'
import type { Product } from '../types'
import { fmtEuro } from './ui'

interface ProductTileProps {
  product: Product
  categorieKleur?: string
  /** Hoe vaak dit product al in de huidige bestelling zit */
  inBestelling?: number
  onToevoegen: () => void
}

/**
 * Producttegel. Tekst staat altijd in de standaard tekstkleur op een licht
 * getinte achtergrond, zodat elke categoriekleur goed leesbaar blijft.
 */
export function ProductTile({ product, categorieKleur, inBestelling = 0, onToevoegen }: ProductTileProps) {
  const kleur = categorieKleur ?? product.kleur ?? '#8E8E93'
  const heeftOpties = (product.variaties?.length ?? 0) > 0 || (product.extras?.length ?? 0) > 0
  const actief = inBestelling > 0

  return (
    <button
      onClick={onToevoegen}
      className="press relative flex flex-col justify-between text-left w-full min-h-[116px] p-3.5 pt-4 rounded-[18px] overflow-hidden"
      style={{
        background: `linear-gradient(180deg, color-mix(in srgb, ${kleur} 13%, var(--surface)) 0%, var(--surface) 78%)`,
        boxShadow: actief
          ? '0 0 0 2.5px var(--accent), var(--shadow-card)'
          : 'var(--shadow-card)',
      }}
    >
      {/* Categoriekleur als dunne lijn bovenaan */}
      <span aria-hidden className="absolute inset-x-0 top-0 h-[5px]" style={{ background: kleur }} />

      <span className="text-[17px] leading-[21px] font-semibold tracking-[-0.012em] text-[var(--label)] line-clamp-3 pr-6">
        {product.naam}
      </span>

      <span className="flex items-end justify-between gap-2 mt-3">
        <span className="text-[16px] font-semibold tabular-nums text-[var(--label-2)]">
          {fmtEuro(product.prijs)}
          {product.prijsType === 'kg' && <span className="text-[13px] font-medium text-[var(--label-3)]"> /kg</span>}
        </span>
        {heeftOpties && (
          <span className="flex items-center text-[12px] font-semibold text-[var(--label-3)]">
            Opties<ChevronRight size={14} strokeWidth={2.5} />
          </span>
        )}
      </span>

      {actief && (
        <span
          key={inBestelling}
          className="anim-pop absolute top-2.5 right-2.5 min-w-[26px] h-[26px] px-1.5 rounded-full grid place-items-center bg-[var(--accent)] text-white text-[14px] font-bold tabular-nums"
          aria-label={`${inBestelling} in bestelling`}
        >
          {Number.isInteger(inBestelling) ? inBestelling : '•'}
        </span>
      )}
    </button>
  )
}
