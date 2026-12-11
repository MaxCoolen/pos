import { useState } from 'react'
import { Loader2, Plus, LogOut } from 'lucide-react'
import { usePersoneelStore, MEDEWERKER_KLEUREN } from '../store/usePersoneelStore'
import { useAuthStore } from '../store/useAuthStore'
import { useInstellingenStore } from '../store/useInstellingenStore'
import { useCartStore } from '../store/useCartStore'
import { Avatar, Button, Merk, TextField } from '../components/ui'

/** "Wie ben jij?" — vergrendelscherm-stijl. Tik op je naam en je kassa (met eigen bestelling) opent. */
export function EmployeeSelectPage() {
  const medewerkers = usePersoneelStore((s) => s.medewerkers)
  const setActiveMedewerker = usePersoneelStore((s) => s.setActiveMedewerker)
  const voegMedewerkerToe = usePersoneelStore((s) => s.voegMedewerkerToe)
  const uitloggen = useAuthStore((s) => s.uitloggen)
  const { bedrijfsnaam, logo } = useInstellingenStore()
  const eigenaarId = useCartStore((s) => s.eigenaarId)
  const huidigeItems = useCartStore((s) => s.items)
  const geparkeerd = useCartStore((s) => s.geparkeerd)

  const [toonFormulier, setToonFormulier] = useState(false)
  const [naam, setNaam] = useState('')
  const [bezig, setBezig] = useState(false)

  function initialen(n: string) {
    return n.trim().split(/\s+/).map((w) => w[0]?.toUpperCase() ?? '').slice(0, 2).join('')
  }

  /** Aantal artikelen dat nog in de bestelling van deze medewerker staat */
  function openItems(id: string) {
    const lijst = id === eigenaarId ? huidigeItems : geparkeerd[id] ?? []
    return lijst.length
  }

  async function voegToe(e: React.FormEvent) {
    e.preventDefault()
    if (!naam.trim() || bezig) return
    setBezig(true)
    const ok = await voegMedewerkerToe({
      naam: naam.trim(),
      initialen: initialen(naam),
      kleur: MEDEWERKER_KLEUREN[medewerkers.length % MEDEWERKER_KLEUREN.length]!,
      rol: 'admin',
    })
    setBezig(false)
    // Alleen sluiten als het echt is opgeslagen (offline wordt geweigerd met een melding)
    if (ok) {
      setNaam('')
      setToonFormulier(false)
    }
  }

  const datum = new Date().toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <div className="relative min-h-[100dvh] flex flex-col items-center justify-center px-6 py-12 overflow-hidden bg-[var(--bg)]">
      {/* Zachte achtergrondgloed in de accentkleur */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(60% 50% at 50% 0%, var(--accent-tint-2), transparent 70%), radial-gradient(40% 40% at 100% 100%, var(--green-tint), transparent 70%)',
        }}
      />

      <div className="relative w-full max-w-[760px]">
        <header className="anim-rise flex flex-col items-center text-center mb-10">
          <Merk logo={logo} size={64} />
          <p className="t-subhead text-[var(--label-3)] mt-5 capitalize">{datum}</p>
          <h1 className="text-[44px] leading-[50px] font-bold tracking-[-0.03em] text-[var(--label)] mt-1">
            Wie ben jij?
          </h1>
          <p className="t-callout text-[var(--label-2)] mt-2">
            Tik op je naam om {bedrijfsnaam ? <b className="font-semibold">{bedrijfsnaam}</b> : 'de kassa'} te openen
          </p>
        </header>

        {toonFormulier || medewerkers.length === 0 ? (
          <form
            onSubmit={(e) => void voegToe(e)}
            className="anim-rise card mx-auto max-w-[380px] p-6 space-y-4"
          >
            <div>
              <p className="t-headline text-[var(--label)]">
                {medewerkers.length === 0 ? 'Eerste medewerker' : 'Nieuwe medewerker'}
              </p>
              <p className="t-footnote text-[var(--label-3)] mt-0.5">Elke medewerker krijgt een eigen bestelling op de kassa.</p>
            </div>
            <TextField
              value={naam}
              onChange={(e) => setNaam(e.target.value)}
              placeholder="Naam, bijv. Sanne de Vries"
              autoFocus
              className="w-full h-12"
            />
            <div className="flex gap-2.5">
              {medewerkers.length > 0 && (
                <Button size="lg" className="flex-1" onClick={() => { setToonFormulier(false); setNaam('') }}>
                  Annuleren
                </Button>
              )}
              <Button type="submit" size="lg" variant="primary" className="flex-1" disabled={!naam.trim() || bezig}>
                {bezig ? <><Loader2 size={18} className="animate-spin" /> Opslaan…</> : 'Toevoegen'}
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap justify-center gap-x-4 gap-y-6">
            {medewerkers.map((m, i) => {
              const open = openItems(m.id)
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setActiveMedewerker(m.id)}
                  className="press group anim-pop w-[132px] flex flex-col items-center gap-3 py-3 rounded-[24px] hover:bg-[var(--fill-3)]"
                  style={{ animationDelay: `${80 + i * 45}ms` }}
                >
                  <span className="relative">
                    <span
                      className="block rounded-full transition-shadow duration-300"
                      style={{ boxShadow: `0 10px 24px color-mix(in srgb, ${m.kleur} 35%, transparent)` }}
                    >
                      <Avatar naam={m.naam} initialen={m.initialen} kleur={m.kleur} size={88} />
                    </span>
                    {open > 0 && (
                      <span
                        className="absolute -top-1 -right-1 min-w-[26px] h-[26px] px-1.5 rounded-full grid place-items-center text-[13px] font-bold text-white bg-[var(--orange)] tabular-nums"
                        style={{ boxShadow: '0 0 0 3px var(--bg)' }}
                        title={`${open} artikel(en) in open bestelling`}
                      >
                        {open}
                      </span>
                    )}
                  </span>
                  <span className="t-headline text-[var(--label)] max-w-full truncate px-2">{m.naam.split(' ')[0]}</span>
                </button>
              )
            })}

            <button
              type="button"
              onClick={() => setToonFormulier(true)}
              className="press anim-pop w-[132px] flex flex-col items-center gap-3 py-3 rounded-[24px] hover:bg-[var(--fill-3)]"
              style={{ animationDelay: `${80 + medewerkers.length * 45}ms` }}
            >
              <span className="w-[88px] h-[88px] rounded-full grid place-items-center bg-[var(--fill-2)] text-[var(--label-2)]">
                <Plus size={32} strokeWidth={2} />
              </span>
              <span className="t-headline text-[var(--label-3)]">Toevoegen</span>
            </button>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={uitloggen}
        className="press relative mt-14 inline-flex items-center gap-2 h-10 px-4 rounded-full t-subhead font-medium text-[var(--label-3)] hover:bg-[var(--fill-3)] hover:text-[var(--label-2)]"
      >
        <LogOut size={16} /> Uitloggen
      </button>
    </div>
  )
}
