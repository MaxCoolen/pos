import { X, AlertTriangle, CheckCircle2, Info } from 'lucide-react'
import { useMeldingStore } from '../store/useMeldingStore'

const STIJL = {
  fout:   { kleur: 'var(--red-bright)',   Icon: AlertTriangle },
  succes: { kleur: 'var(--green-bright)', Icon: CheckCircle2 },
  info:   { kleur: 'var(--accent)',       Icon: Info },
} as const

/** Meldingen als zwevende "pillen" onderin, zoals iOS-banners */
export function Meldingen() {
  const meldingen = useMeldingStore((s) => s.meldingen)
  const sluit = useMeldingStore((s) => s.sluit)
  if (meldingen.length === 0) return null

  return (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[100] flex flex-col items-center gap-2 w-[min(92vw,460px)] print:hidden">
      {meldingen.map((m) => {
        const { kleur, Icon } = STIJL[m.soort]
        return (
          <div
            key={m.id}
            role="alert"
            className="anim-toast material w-full flex items-center gap-3 rounded-[20px] pl-3 pr-2 py-2.5"
            style={{ boxShadow: 'var(--shadow-float)' }}
          >
            <span className="w-8 h-8 rounded-full grid place-items-center text-white shrink-0" style={{ background: kleur }}>
              <Icon size={17} strokeWidth={2.4} />
            </span>
            <p className="flex-1 t-subhead font-medium text-[var(--label)]">{m.tekst}</p>
            <button
              type="button"
              onClick={() => sluit(m.id)}
              className="w-8 h-8 grid place-items-center rounded-full text-[var(--label-3)] hover:bg-[var(--fill-3)] shrink-0"
              aria-label="Sluiten"
            >
              <X size={16} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
