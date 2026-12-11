import { useEffect, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { CategoryBar } from '../components/CategoryBar'
import { ProductGrid } from '../components/ProductGrid'
import { Cart } from '../components/Cart'

export function POSPage() {
  const [actieveCategorie, setActieveCategorie] = useState<string>('Alles')
  const [zoek, setZoek] = useState('')
  const zoekRef = useRef<HTMLInputElement>(null)

  // "/" springt naar zoeken (zoals in Lightspeed/Spotlight), Escape wist
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const inVeld = (e.target as HTMLElement)?.tagName === 'INPUT'
      if (e.key === '/' && !inVeld) { e.preventDefault(); zoekRef.current?.focus() }
      if (e.key === 'Escape' && document.activeElement === zoekRef.current) { setZoek(''); zoekRef.current?.blur() }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  return (
    <div className="flex flex-1 overflow-hidden bg-[var(--bg)]">
      <section className="flex-1 flex flex-col min-w-0">
        {/* Werkbalk: zoeken + categorieën */}
        <div className="px-6 pt-5 pb-3 flex flex-col gap-3 shrink-0">
          <div className="relative">
            <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--label-3)] pointer-events-none" />
            <input
              ref={zoekRef}
              value={zoek}
              onChange={(e) => setZoek(e.target.value)}
              placeholder="Zoek product"
              aria-label="Zoek product"
              className="w-full h-12 pl-11 pr-11 rounded-[14px] bg-[var(--fill-2)] t-callout text-[var(--label)] placeholder:text-[var(--label-3)] outline-none border border-transparent focus:border-[var(--accent)] focus:bg-[var(--surface)] transition-colors"
            />
            {zoek && (
              <button
                onClick={() => { setZoek(''); zoekRef.current?.focus() }}
                aria-label="Zoekopdracht wissen"
                className="press absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full grid place-items-center bg-[var(--label-4)] text-[var(--surface)]"
              >
                <X size={14} strokeWidth={3} />
              </button>
            )}
          </div>
          {!zoek && <CategoryBar actief={actieveCategorie} onChange={setActieveCategorie} />}
        </div>

        <div className="flex-1 overflow-y-auto scroll-thin px-6 pb-6">
          <ProductGrid actieveCategorie={zoek ? 'Alles' : actieveCategorie} zoekterm={zoek} />
        </div>
      </section>

      <Cart />
    </div>
  )
}
