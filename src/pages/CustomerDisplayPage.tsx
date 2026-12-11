import { useEffect, useMemo, useState } from 'react'
import { usePromoStore, PROMO_CACHE_KEY, type Promotie } from '../store/usePromoStore'
import { useKortingStore } from '../store/useKortingStore'
import { useInstellingenStore } from '../store/useInstellingenStore'
import { berekenKortingen, berekenItemKortingMap } from '../utils/kortingBerekening'
import { PromoSlideshow } from '../components/PromoSlideshow'
import { ruimVideoCacheOp } from '../lib/promoVideo'
import { Merk, fmtEuro } from '../components/ui'
import type { CartItem } from '../types'

export const KLANTENDISP_KEY = 'pos-klantendisp-items'

function leesItems(): CartItem[] {
  try {
    const raw = localStorage.getItem(KLANTENDISP_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

// Het klantenscherm is altijd licht, los van het thema van de kassa:
// het staat naar de klant toe en moet in daglicht goed leesbaar zijn.
const LICHT: React.CSSProperties = {
  ['--bg' as string]: '#F2F2F7',
  ['--surface' as string]: '#FFFFFF',
  ['--label' as string]: '#1D1D1F',
  ['--label-2' as string]: 'rgba(60,60,67,0.78)',
  ['--label-3' as string]: 'rgba(60,60,67,0.52)',
  ['--separator' as string]: 'rgba(60,60,67,0.14)',
  ['--fill-3' as string]: 'rgba(118,118,128,0.08)',
  ['--green' as string]: '#248A3D',
  ['--accent' as string]: '#007AFF',
}

// ─── welkom (lege bestelling) ─────────────────────────────────────────────────

function Welkom({ promoties, bedrijfsnaam, logo }: { promoties: Promotie[]; bedrijfsnaam: string; logo: string | null }) {
  if (promoties.length > 0) {
    return (
      <div className="h-screen w-screen bg-black overflow-hidden relative">
        <PromoSlideshow promoties={promoties} className="w-full h-full" />
        <div
          className="absolute bottom-0 inset-x-0 px-10 py-8 flex items-center gap-4"
          style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.7), transparent)' }}
        >
          {logo && <img src={logo} alt="" className="max-h-10 w-auto object-contain" />}
          <p className="text-white text-[26px] font-semibold tracking-[-0.02em]">{bedrijfsnaam}</p>
        </div>
      </div>
    )
  }
  return (
    <div className="relative h-screen w-screen flex flex-col items-center justify-center bg-[var(--bg)]" style={LICHT}>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: 'radial-gradient(60% 50% at 50% 0%, rgba(0,122,255,0.12), transparent 70%)' }}
      />
      <div className="relative anim-rise flex flex-col items-center text-center">
        <Merk logo={logo} size={112} />
        <p className="mt-8 text-[56px] leading-[62px] font-bold tracking-[-0.035em] text-[var(--label)]">Welkom</p>
        <p className="mt-2 text-[24px] font-medium text-[var(--label-3)]">{bedrijfsnaam}</p>
      </div>
    </div>
  )
}

// ─── bestelling ───────────────────────────────────────────────────────────────

function Bestelling({
  items, bedrijfsnaam, logo, kortingMap, bruto, netto, korting,
}: {
  items: CartItem[]
  bedrijfsnaam: string
  logo: string | null
  kortingMap: Map<string, number>
  bruto: number
  netto: number
  korting: number
}) {
  const heeftKorting = korting > 0.005
  const aantal = items.reduce((s, i) => s + (i.product.prijsType === 'kg' ? 1 : i.aantal), 0)

  return (
    <div className="flex flex-col h-full bg-[var(--surface)]" style={{ boxShadow: '0.5px 0 0 var(--separator)' }}>
      <header className="flex items-center gap-4 px-8 pt-7 pb-5 shrink-0">
        <Merk logo={logo} size={48} />
        <div className="min-w-0">
          <p className="text-[22px] font-semibold tracking-[-0.02em] text-[var(--label)] truncate">{bedrijfsnaam}</p>
          <p className="text-[15px] font-medium text-[var(--label-3)]">Uw bestelling · {aantal} {aantal === 1 ? 'artikel' : 'artikelen'}</p>
        </div>
      </header>

      <ul className="flex-1 overflow-y-auto scrollbar-hide px-4">
        {items.map((item) => {
          const isKg = item.product.prijsType === 'kg'
          const lijn = item.product.prijs * item.aantal
          const itemKorting = kortingMap.get(item.product.id) ?? 0
          const metKorting = itemKorting > 0.005
          const extras = [
            item.geselecteerdeVariatie?.naam,
            ...(item.geselecteerdeExtras ?? []).map((e) => `+ ${e.naam}`),
          ].filter(Boolean)

          return (
            <li key={item.product.id} className="anim-rise flex items-start gap-4 px-4 py-4 border-b border-[var(--separator)] last:border-0">
              <span className="min-w-[52px] h-[38px] px-2 rounded-[10px] grid place-items-center bg-[var(--fill-3)] text-[18px] font-semibold tabular-nums text-[var(--label)]">
                {isKg ? `${Math.round(item.aantal * 1000)}g` : `${item.aantal}×`}
              </span>
              <div className="flex-1 min-w-0 pt-1">
                <p className="text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-[var(--label)] truncate">{item.product.naam}</p>
                {extras.length > 0 && (
                  <p className="text-[16px] text-[var(--label-3)] mt-0.5 truncate">{extras.join(' · ')}</p>
                )}
                {isKg && (
                  <p className="text-[15px] text-[var(--label-3)] mt-0.5 tabular-nums">{fmtEuro(item.product.prijs)} per kg</p>
                )}
              </div>
              <div className="text-right pt-1 shrink-0">
                {metKorting && <p className="text-[15px] text-[var(--label-3)] line-through tabular-nums">{fmtEuro(lijn)}</p>}
                <p className={`text-[22px] leading-[28px] font-semibold tabular-nums ${metKorting ? 'text-[var(--green)]' : 'text-[var(--label)]'}`}>
                  {fmtEuro(Math.max(0, lijn - itemKorting))}
                </p>
              </div>
            </li>
          )
        })}
      </ul>

      <footer className="shrink-0 px-8 pt-5 pb-8 bg-[var(--bg)]">
        {heeftKorting && (
          <div className="space-y-1 mb-3 text-[17px]">
            <div className="flex justify-between text-[var(--label-3)]">
              <span>Subtotaal</span><span className="tabular-nums">{fmtEuro(bruto)}</span>
            </div>
            <div className="flex justify-between font-semibold text-[var(--green)]">
              <span>Korting</span><span className="tabular-nums">−{fmtEuro(korting)}</span>
            </div>
          </div>
        )}
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-[22px] font-semibold text-[var(--label-2)]">Totaal</span>
          <span key={netto} className="anim-pop text-[64px] leading-[1] font-bold tracking-[-0.04em] tabular-nums text-[var(--label)]">
            {fmtEuro(netto)}
          </span>
        </div>
      </footer>
    </div>
  )
}

// ─── pagina ───────────────────────────────────────────────────────────────────

export function CustomerDisplayPage() {
  const { promoties } = usePromoStore()
  const { kortingen } = useKortingStore()
  const { bedrijfsnaam, logo } = useInstellingenStore()

  const [items, setItems] = useState<CartItem[]>(leesItems)

  // Volledig scherm bij openen
  useEffect(() => {
    const el = document.documentElement
    if (el.requestFullscreen) el.requestFullscreen().catch(() => {})
  }, [])

  // Promoties: dit venster draait los van de kassa en laadt ze daarom zelf
  // (Supabase + live-updates). Offline blijft de lokale kopie staan.
  useEffect(() => {
    const laad = () => {
      const storeId = localStorage.getItem('pos-device-store')
      if (storeId && navigator.onLine) void usePromoStore.getState().initialiseer(storeId)
    }
    laad()
    window.addEventListener('online', laad)
    const id = setInterval(laad, 15 * 60 * 1000)
    return () => { window.removeEventListener('online', laad); clearInterval(id) }
  }, [])

  // Live meelezen met de kassa (storage-event + elke seconde als vangnet)
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key === KLANTENDISP_KEY) {
        try { setItems(e.newValue ? JSON.parse(e.newValue) : []) } catch { setItems([]) }
      }
      // Wijzigingen op de kassa (promoties, kortingen, logo/naam) direct overnemen
      else if (e.key === PROMO_CACHE_KEY) void usePromoStore.persist.rehydrate()
      else if (e.key === 'pos-kortingen') void useKortingStore.persist.rehydrate()
      else if (e.key === 'pos-instellingen') void useInstellingenStore.persist.rehydrate()
    }
    window.addEventListener('storage', onStorage)
    const id = setInterval(() => setItems(leesItems()), 1000)
    return () => { window.removeEventListener('storage', onStorage); clearInterval(id) }
  }, [])

  const { totaal: korting } = useMemo(() => berekenKortingen(items, kortingen), [items, kortingen])
  const kortingMap = useMemo(() => berekenItemKortingMap(items, kortingen), [items, kortingen])

  const bruto = items.reduce((s, i) => s + i.product.prijs * i.aantal, 0)
  const netto = Math.max(0, bruto - korting)
  const actiefPromos = useMemo(() => promoties.filter((p) => p.actief), [promoties])

  // Lokaal bewaarde video's van verwijderde promoties opruimen (niet bij een lege
  // lijst: die kan ook betekenen dat er nog niets geladen is)
  useEffect(() => {
    if (promoties.length > 0) void ruimVideoCacheOp(promoties.map((p) => p.videoUrl))
  }, [promoties])

  if (items.length === 0) {
    return <Welkom promoties={actiefPromos} bedrijfsnaam={bedrijfsnaam} logo={logo} />
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--bg)]" style={LICHT}>
      <div className="w-[40%] min-w-[420px] shrink-0 overflow-hidden">
        <Bestelling
          items={items}
          bedrijfsnaam={bedrijfsnaam}
          logo={logo}
          kortingMap={kortingMap}
          bruto={bruto}
          netto={netto}
          korting={korting}
        />
      </div>
      <div className="flex-1 overflow-hidden">
        {actiefPromos.length > 0 ? (
          <PromoSlideshow promoties={actiefPromos} className="w-full h-full" />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center">
            <Merk logo={logo} size={96} />
            <p className="mt-6 text-[32px] font-semibold tracking-[-0.025em] text-[var(--label-2)]">{bedrijfsnaam}</p>
          </div>
        )}
      </div>
    </div>
  )
}
