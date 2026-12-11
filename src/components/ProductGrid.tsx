import { useMemo, useState } from 'react'
import { PackageSearch } from 'lucide-react'
import { useProductStore } from '../store/useProductStore'
import { useCartStore } from '../store/useCartStore'
import { useCategorieStore } from '../store/useCategorieStore'
import { ProductTile } from './ProductTile'
import { VariatieModal } from './VariatieModal'
import { EmptyState } from './ui'
import type { Product } from '../types'

interface ProductGridProps {
  actieveCategorie: string
  zoekterm?: string
}

export function ProductGrid({ actieveCategorie, zoekterm = '' }: ProductGridProps) {
  const producten = useProductStore((s) => s.producten)
  const categorieen = useCategorieStore((s) => s.categorieen)
  const items = useCartStore((s) => s.items)
  const voegToe = useCartStore((s) => s.voegToe)
  const [kiesProduct, setKiesProduct] = useState<Product | null>(null)

  const categorieMap = useMemo(() => {
    const map: Record<string, { volgorde: number; kleur: string }> = {}
    for (const cat of categorieen ?? []) map[cat.naam] = { volgorde: cat.volgorde ?? 0, kleur: cat.kleur }
    return map
  }, [categorieen])

  // Aantal per basisproduct in de bestelling (variaties tellen mee onder het basisproduct)
  const aantalInBestelling = useMemo(() => {
    const m = new Map<string, number>()
    for (const i of items) {
      const basisId = i.product.id.split('__')[0]!
      const stuks = i.product.prijsType === 'kg' ? 0.5 : i.aantal // kg: alleen markeren
      m.set(basisId, (m.get(basisId) ?? 0) + stuks)
    }
    return m
  }, [items])

  const gefilterd = useMemo(() => {
    const q = zoekterm.trim().toLocaleLowerCase('nl')
    const basis = q
      ? producten.filter((p) => p.naam.toLocaleLowerCase('nl').includes(q) || p.categorie.toLocaleLowerCase('nl').includes(q))
      : actieveCategorie === 'Alles'
        ? producten
        : producten.filter((p) => p.categorie === actieveCategorie)

    return [...basis].sort((a, b) => {
      const va = categorieMap[a.categorie]?.volgorde ?? 999
      const vb = categorieMap[b.categorie]?.volgorde ?? 999
      if (va !== vb) return va - vb
      return a.naam.localeCompare(b.naam, 'nl')
    })
  }, [producten, actieveCategorie, categorieMap, zoekterm])

  if (gefilterd.length === 0) {
    return (
      <EmptyState
        icon={<PackageSearch size={28} />}
        title={zoekterm ? `Geen resultaat voor “${zoekterm}”` : 'Nog geen producten'}
        text={zoekterm ? 'Controleer de spelling of kies een categorie.' : 'Voeg producten toe via Productbeheer.'}
      />
    )
  }

  return (
    <>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(156px, 1fr))' }}>
        {gefilterd.map((product) => (
          <ProductTile
            key={product.id}
            product={product}
            categorieKleur={categorieMap[product.categorie]?.kleur}
            inBestelling={aantalInBestelling.get(product.id) ?? 0}
            onToevoegen={() => {
              const heeftKeuze = (product.variaties?.length ?? 0) > 0 || (product.extras?.length ?? 0) > 0
              if (heeftKeuze) setKiesProduct(product)
              else voegToe(product)
            }}
          />
        ))}
      </div>

      {kiesProduct && (
        <VariatieModal
          product={kiesProduct}
          onToevoegen={(virtueel, variatie, extras) => voegToe(virtueel, variatie, extras)}
          onSluiten={() => setKiesProduct(null)}
        />
      )}
    </>
  )
}
