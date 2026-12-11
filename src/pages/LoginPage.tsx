import { useState, type FormEvent } from 'react'
import { AlertCircle, Loader2, Eye, EyeOff } from 'lucide-react'
import { useAuthStore } from '../store/useAuthStore'
import { IS_KASSA } from '../lib/modus'
import { Button, Merk } from '../components/ui'

export function LoginPage() {
  const { inloggen, laden } = useAuthStore()
  const [email, setEmail] = useState('')
  const [wachtwoord, setWachtwoord] = useState('')
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState<string | null>(null)
  const [toonWachtwoord, setToonWachtwoord] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setFout(null)
    setBezig(true)
    const ok = await inloggen(email, wachtwoord)
    // Lees de fout ná het inloggen uit de store (niet uit de render van daarvoor)
    if (!ok) setFout(useAuthStore.getState().fout ?? 'Inloggen mislukt. Controleer je e-mail en wachtwoord.')
    setBezig(false)
  }

  const isBezig = bezig || laden
  const kanInloggen = !isBezig && !!email && !!wachtwoord

  const veld =
    'w-full h-[52px] px-4 bg-transparent text-[var(--label)] placeholder:text-[var(--label-4)] t-body outline-none'

  return (
    <div className="relative min-h-[100dvh] flex items-center justify-center px-6 py-12 overflow-hidden bg-[var(--bg)]">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: 'radial-gradient(70% 55% at 50% 0%, var(--accent-tint-2), transparent 70%)' }}
      />

      <div className="relative w-full max-w-[400px]">
        <div className="anim-rise flex flex-col items-center text-center mb-8">
          <Merk size={72} />
          <h1 className="text-[34px] leading-[41px] font-bold tracking-[-0.026em] text-[var(--label)] mt-6">
            Mercaro POS
          </h1>
          <p className="t-callout text-[var(--label-2)] mt-1.5">
            {IS_KASSA ? 'Log in om de kassa te starten' : 'Log in voor rapportages en beheer'}
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="anim-rise space-y-4" style={{ animationDelay: '80ms' }}>
          {fout && (
            <div className="anim-pop flex items-start gap-3 rounded-[14px] px-4 py-3 bg-[var(--red-tint)]">
              <AlertCircle size={18} className="text-[var(--red)] shrink-0 mt-px" />
              <p className="t-subhead text-[var(--red)]">{fout}</p>
            </div>
          )}

          {/* Gegroepeerde invoer, zoals in iOS */}
          <div className="card overflow-hidden divide-y divide-[var(--separator)] focus-within:ring-2 focus-within:ring-[var(--accent-tint-2)] transition-shadow">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="E-mailadres"
              autoComplete="username"
              required
              autoFocus
              aria-label="E-mailadres"
              className={veld}
            />
            <div className="relative">
              <input
                type={toonWachtwoord ? 'text' : 'password'}
                value={wachtwoord}
                onChange={(e) => setWachtwoord(e.target.value)}
                placeholder="Wachtwoord"
                autoComplete="current-password"
                required
                aria-label="Wachtwoord"
                className={`${veld} pr-12`}
              />
              <button
                type="button"
                onClick={() => setToonWachtwoord(!toonWachtwoord)}
                tabIndex={-1}
                aria-label={toonWachtwoord ? 'Wachtwoord verbergen' : 'Wachtwoord tonen'}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 grid place-items-center rounded-full text-[var(--label-3)] hover:bg-[var(--fill-3)]"
              >
                {toonWachtwoord ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <Button type="submit" variant="primary" size="lg" full disabled={!kanInloggen}>
            {isBezig ? <><Loader2 size={18} className="animate-spin" /> Even geduld…</> : 'Inloggen'}
          </Button>
        </form>

        <p className="t-caption text-[var(--label-4)] text-center mt-12">Mercaro POS</p>
      </div>
    </div>
  )
}
