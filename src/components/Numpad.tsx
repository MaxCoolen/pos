import { Delete } from 'lucide-react'

export type NumpadMode = 'stuk' | 'kg'

interface NumpadProps {
  onKey: (key: string) => void
  mode?: NumpadMode
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '←'] as const

/** Cijfertoetsen in de stijl van de iOS-rekenmachine, groot genoeg voor snelle duimen */
export function Numpad({ onKey }: NumpadProps) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {KEYS.map((key) => {
        const stijl =
          key === 'C'
            ? 'bg-[var(--red-tint)] text-[var(--red)]'
            : key === '←'
              ? 'bg-[var(--fill-2)] text-[var(--label-2)]'
              : 'bg-[var(--fill-3)] text-[var(--label)] hover:bg-[var(--fill-2)]'
        return (
          <button
            key={key}
            onClick={() => onKey(key)}
            aria-label={key === '←' ? 'Wissen' : key === 'C' ? 'Regel verwijderen' : key}
            className={`press h-[52px] rounded-[14px] grid place-items-center text-[22px] font-semibold tabular-nums select-none ${stijl}`}
          >
            {key === '←' ? <Delete size={22} strokeWidth={2.2} /> : key}
          </button>
        )
      })}
    </div>
  )
}
