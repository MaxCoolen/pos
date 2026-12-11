// Laadscherm in dezelfde stijl als het opstartscherm in index.html (ademend merkteken).
import { Merk } from './ui'

export function LaadScherm({ bericht }: { bericht?: string }) {
  return (
    <div className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-[var(--bg)]">
      <style>{`
        @keyframes laad-adem { 0%,100% { transform: scale(1); opacity: .9 } 50% { transform: scale(1.06); opacity: 1 } }
        .laad-adem { animation: laad-adem 2.4s var(--spring-smooth, ease-in-out) infinite; }
      `}</style>
      <div className="laad-adem">
        <Merk size={64} />
      </div>
      <div className="mt-7 w-5 h-5 rounded-full border-2 border-[var(--fill)] border-t-[var(--accent)] animate-spin" aria-hidden />
      {bericht && <p className="t-subhead text-[var(--label-3)] mt-4">{bericht}</p>}
    </div>
  )
}
