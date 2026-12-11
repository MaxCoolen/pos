import { useMemo } from 'react'
import { useCategorieStore } from '../store/useCategorieStore'

interface CategoryBarProps {
  actief: string
  onChange: (categorie: string) => void
}

export function CategoryBar({ actief, onChange }: CategoryBarProps) {
  const categorieen = useCategorieStore((s) => s.categorieen)

  const gesorteerd = useMemo(
    () => [...(categorieen ?? [])].sort((a, b) => (a.volgorde ?? 0) - (b.volgorde ?? 0)),
    [categorieen],
  )

  return (
    <nav aria-label="Categorieën" className="flex gap-2 overflow-x-auto scrollbar-hide -mx-6 px-6">
      {[{ naam: 'Alles', kleur: '' }, ...gesorteerd].map(({ naam, kleur }) => {
        const isActief = actief === naam
        return (
          <button
            key={naam}
            onClick={() => onChange(naam)}
            aria-pressed={isActief}
            className={`press flex items-center gap-2 h-11 px-4 rounded-full whitespace-nowrap shrink-0 text-[15px] font-semibold ${
              isActief
                ? 'bg-[var(--label)] text-[var(--surface)]'
                : 'bg-[var(--surface)] text-[var(--label)] hover:bg-[var(--surface-2)]'
            }`}
            style={isActief ? undefined : { boxShadow: 'var(--shadow-card)' }}
          >
            {kleur && (
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: kleur, boxShadow: '0 0 0 1.5px color-mix(in srgb, currentColor 18%, transparent)' }}
              />
            )}
            {naam}
          </button>
        )
      })}
    </nav>
  )
}
