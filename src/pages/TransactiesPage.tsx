import { useEffect, useMemo, useState } from 'react'
import { Loader2, Search, WifiOff, X } from 'lucide-react'
import { useTransactieStore, startVanDag } from '../store/useTransactieStore'
import { useAppStore } from '../store/useAppStore'
import { IS_KASSA } from '../lib/modus'
import { TransactieLijst, datumLang } from '../components/TransactieLijst'
import { PageHeader, Segmented } from '../components/ui'
import type { Transactie } from '../types'

type Filter = 'alle' | 'pin' | 'contant'

/** Past een transactie bij het filter? Gesplitst telt mee bij pin én contant. */
function pastBij(t: Transactie, filter: Filter) {
  if (filter === 'alle') return true
  return t.betaalmethode === filter || t.betaalmethode === 'gesplitst'
}

/** Zoeken op bestelnummer, product of medewerker */
function zoekt(t: Transactie, zoek: string) {
  const z = zoek.trim().toLowerCase()
  if (!z) return true
  if (t.bestelnummer != null && String(t.bestelnummer) === z.replace(/^nr\.?\s*/, '')) return true
  return t.regels.some((r) => r.naam.toLowerCase().includes(z)) || (t.medewerker ?? '').toLowerCase().includes(z)
}

/**
 * Transacties van vandaag: per verkoop de tijd, producten, betaalmethode en
 * het bedrag. Bewust zonder dag- of omzettotaal (dat staat in Rapportages).
 * Werkt op de kassa (lokale verkopen, direct na afrekenen zichtbaar) en op
 * afstand (Supabase + live-updates).
 */
export function TransactiesPage() {
  const transacties = useTransactieStore((s) => s.transacties)
  const laden = useTransactieStore((s) => s.laden)
  const laadFout = useTransactieStore((s) => s.laadFout)
  const laadPeriode = useTransactieStore((s) => s.laadPeriode)
  const storeId = useAppStore((s) => s.currentStoreId)
  const [filter, setFilter] = useState<Filter>('alle')
  const [zoek, setZoek] = useState('')

  // "Vandaag" schuift na middernacht vanzelf door
  const [vandaag, setVandaag] = useState(() => startVanDag(new Date()).getTime())
  useEffect(() => {
    const id = setInterval(() => {
      const nu = startVanDag(new Date()).getTime()
      setVandaag((v) => (v === nu ? v : nu))
    }, 60_000)
    return () => clearInterval(id)
  }, [])

  // Op afstand: verkopen van vandaag vers ophalen (daarna houden live-updates
  // de lijst bij). De kassa heeft ze zelf al lokaal.
  useEffect(() => {
    if (!IS_KASSA && storeId) void laadPeriode(storeId, new Date(vandaag), new Date())
  }, [storeId, vandaag, laadPeriode])

  const vanDaag = useMemo(
    () => transacties.filter((t) => new Date(t.tijdstip).getTime() >= vandaag),
    [transacties, vandaag],
  )
  const zichtbaar = useMemo(
    () => vanDaag.filter((t) => pastBij(t, filter) && zoekt(t, zoek)),
    [vanDaag, filter, zoek],
  )
  const gefilterd = filter !== 'alle' || zoek.trim() !== ''

  return (
    <div className="flex-1 overflow-y-auto scroll-thin bg-[var(--bg)]">
      <div className="max-w-[880px] mx-auto px-4 sm:px-6 lg:px-10 pt-1 md:pt-8 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <PageHeader
          title="Transacties"
          subtitle={
            <span className="inline-flex items-center gap-1.5">
              <span className="capitalize">{datumLang(new Date(vandaag))}</span> · {vanDaag.length} {vanDaag.length === 1 ? 'transactie' : 'transacties'}
              {laden && <Loader2 size={13} className="animate-spin" />}
              {!IS_KASSA && laadFout && !laden && (
                <span className="inline-flex items-center gap-1 text-[var(--orange)]"><WifiOff size={13} /> Niet bijgewerkt</span>
              )}
            </span>
          }
        />

        <div className="flex flex-col sm:flex-row gap-3 mb-6">
          <div className="sm:w-[300px]">
            <Segmented<Filter>
              value={filter}
              onChange={setFilter}
              size={IS_KASSA ? 'lg' : 'md'}
              options={[{ value: 'alle', label: 'Alle' }, { value: 'pin', label: 'Pin' }, { value: 'contant', label: 'Contant' }]}
            />
          </div>
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--label-3)] pointer-events-none" />
            <input
              value={zoek}
              onChange={(e) => setZoek(e.target.value)}
              placeholder="Zoek op bestelnummer of product"
              inputMode="search"
              className={`w-full ${IS_KASSA ? 'h-11' : 'h-9'} pl-9 pr-9 rounded-[10px] bg-[var(--fill-2)] t-subhead text-[var(--label)] placeholder:text-[var(--label-3)] outline-none focus:ring-2 focus:ring-[var(--accent-tint-2)]`}
            />
            {zoek && (
              <button type="button" aria-label="Wissen" onClick={() => setZoek('')} className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 grid place-items-center rounded-full bg-[var(--label-4)] text-[var(--surface)]">
                <X size={13} strokeWidth={3} />
              </button>
            )}
          </div>
        </div>

        {laden && vanDaag.length === 0 ? (
          <div className="card grid place-items-center py-16 text-[var(--label-3)]"><Loader2 size={24} className="animate-spin" /></div>
        ) : (
          <TransactieLijst
            transacties={zichtbaar}
            toonDagTotaal={false}
            ruim
            leeg={gefilterd
              ? { titel: 'Niets gevonden', tekst: 'Geen transacties van vandaag die hierbij passen.' }
              : { titel: 'Nog geen transacties', tekst: 'Zodra er vandaag iets is afgerekend, staat het hier.' }}
          />
        )}
      </div>
    </div>
  )
}
