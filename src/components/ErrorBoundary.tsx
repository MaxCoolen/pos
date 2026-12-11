import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, RotateCw } from 'lucide-react'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

/**
 * Sleutels die NOOIT gewist mogen worden: niet-gesynchroniseerde verkopen,
 * transacties, de login-sessie en welke vestiging dit apparaat gebruikt.
 * Al het andere is een cache die bij de volgende start uit Supabase terugkomt.
 */
const BEWAREN = ['pos-pending-sync', 'pos-transacties', 'pos-device-store', 'pos-bewaarde-carts']

function wisCaches() {
  for (const sleutel of Object.keys(localStorage)) {
    if (BEWAREN.includes(sleutel)) continue
    if (sleutel.startsWith('sb-')) continue // Supabase-sessie
    localStorage.removeItem(sleutel)
  }
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="min-h-[100dvh] flex items-center justify-center p-6 bg-[var(--bg)]">
        <div className="card anim-rise max-w-md w-full p-7 text-center">
          <span className="mx-auto w-14 h-14 rounded-full grid place-items-center bg-[var(--orange-tint)] text-[var(--orange)]">
            <AlertTriangle size={26} />
          </span>
          <h1 className="t-title2 text-[var(--label)] mt-4">Er ging iets mis</h1>
          <p className="t-subhead text-[var(--label-2)] mt-1.5">
            Je verkopen zijn veilig opgeslagen. Herlaad de kassa om verder te gaan.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="press mt-6 w-full h-14 rounded-[14px] inline-flex items-center justify-center gap-2 bg-[var(--accent)] text-white text-[17px] font-semibold"
          >
            <RotateCw size={18} /> Herladen
          </button>
          <button
            type="button"
            onClick={() => { wisCaches(); window.location.reload() }}
            className="mt-3 t-subhead font-medium text-[var(--accent-text)] hover:underline"
          >
            Lukt dat niet? Lokale cache legen en herladen
          </button>
          <details className="mt-5 text-left">
            <summary className="t-footnote text-[var(--label-3)] cursor-pointer">Technische details</summary>
            <pre className="mt-2 t-caption bg-[var(--fill-3)] rounded-[10px] p-3 overflow-auto max-h-40 text-[var(--red)] whitespace-pre-wrap">
              {this.state.error.message}
            </pre>
          </details>
        </div>
      </div>
    )
  }
}
