import { useEffect, useState } from 'react'
import { useCartStore } from './store/useCartStore'
import { useProductStore } from './store/useProductStore'
import { useCategorieStore } from './store/useCategorieStore'
import { useKortingStore } from './store/useKortingStore'
import { usePersoneelStore } from './store/usePersoneelStore'
import { useInstellingenStore, berekenActiefThema } from './store/useInstellingenStore'
import { useTransactieStore } from './store/useTransactieStore'
import { usePromoStore } from './store/usePromoStore'
import { KLANTENDISP_KEY } from './pages/CustomerDisplayPage'
import { Sidebar, menuItems } from './components/layout/Sidebar'
import { MobielBalk } from './components/layout/MobielBalk'
import { useIsMobiel } from './hooks/useIsMobiel'
import { POSPage } from './pages/POSPage'
import { ProductbeheerPage } from './pages/ProductbeheerPage'
import { RapportagesPage } from './pages/RapportagesPage'
import { InstellingenPage } from './pages/InstellingenPage'
import { BewaardWinkelwagensPage } from './pages/BewaardWinkelwagensPage'
import { TransactiesPage } from './pages/TransactiesPage'
import { LoginPage } from './pages/LoginPage'
import { EmployeeSelectPage } from './pages/EmployeeSelectPage'
import { useAppStore } from './store/useAppStore'
import { useAuthStore } from './store/useAuthStore'
import { BetalingModal } from './components/BetalingModal'
import { ErrorBoundary } from './components/ErrorBoundary'
import { supabase, supabaseIsConfigured } from './lib/supabase'
import { openKlantenscherm, isKlantenschermOpen, detecteerSchermen, meldKlantenschermAuto } from './utils/schermBeheer'
import { LaadScherm } from './components/LaadScherm'
import { IS_KASSA, BEHEER_PAGINAS } from './lib/modus'
import type { Page } from './types'

/** Beheer-data (opnieuw) ophalen uit Supabase; de lokale kopie blijft staan als dat mislukt. */
function laadBeheerData(storeId: string) {
  void useProductStore.getState().initialiseer(storeId)
  void useCategorieStore.getState().initialiseer(storeId)
  void useKortingStore.getState().initialiseer(storeId)
  void usePersoneelStore.getState().initialiseer(storeId)
  void useInstellingenStore.getState().initialiseer(storeId)
  void usePromoStore.getState().initialiseer(storeId)
}

/** Pas het thema toe op <html>, op elk scherm (ook login en medewerkerkeuze) */
function useThema() {
  const thema = useInstellingenStore((s) => s.thema)
  useEffect(() => {
    function pasThemaToe() {
      const actief = berekenActiefThema(thema)
      document.documentElement.classList.toggle('dark', actief === 'dark')    }
    pasThemaToe()
    // Bij 'auto': hercheck elk uur zodat de modus automatisch wisselt
    if (thema === 'auto') {
      const interval = setInterval(pasThemaToe, 60 * 60 * 1000)
      return () => clearInterval(interval)
    }
  }, [thema])
}

function Layout() {
  const opgeslagenPagina = useAppStore((s) => s.huidigePagina)
  // In beheermodus bestaan de kassapagina's niet: val terug op Rapportages
  const huidigePagina: Page = IS_KASSA || BEHEER_PAGINAS.includes(opgeslagenPagina)
    ? opgeslagenPagina
    : 'rapportages'

  // Sync cart state to localStorage so the Customer Display tab can read it
  useEffect(() => {
    if (!IS_KASSA) return
    localStorage.setItem(KLANTENDISP_KEY, JSON.stringify(useCartStore.getState().items))
    const unsubCart = useCartStore.subscribe((state) => {
      localStorage.setItem(KLANTENDISP_KEY, JSON.stringify(state.items))
    })
    return () => {
      unsubCart()
      localStorage.removeItem(KLANTENDISP_KEY)
    }
  }, [])

  // Mobiel: de kleine titel in de navigatiebalk verschijnt zodra de pagina
  // (het directe kind van <main> dat scrollt) voorbij de grote titel is
  const mobiel = useIsMobiel()
  const [gescrold, setGescrold] = useState(false)
  useEffect(() => setGescrold(false), [huidigePagina])
  const titel = menuItems.find((m) => m.id === huidigePagina)?.label ?? ''

  return (
    <div className={`flex h-[100dvh] bg-[var(--bg)] overflow-hidden ${mobiel ? 'flex-col' : ''}`}>
      <Sidebar />
      {mobiel && <MobielBalk titel={titel} gescrold={gescrold} />}

      <main
        className="flex flex-1 min-w-0 min-h-0 overflow-hidden"
        onScrollCapture={mobiel ? (e) => {
          const doel = e.target as HTMLElement
          if (doel.parentElement === e.currentTarget) setGescrold(doel.scrollTop > 34)
        } : undefined}
      >
        {huidigePagina === 'pos' && <POSPage />}
        {huidigePagina === 'bewaard' && <BewaardWinkelwagensPage />}
        {huidigePagina === 'transacties' && <TransactiesPage />}
        {huidigePagina === 'productbeheer' && <ProductbeheerPage />}
        {huidigePagina === 'rapportages' && <RapportagesPage />}
        {huidigePagina === 'instellingen' && <InstellingenPage />}
      </main>

      {/* Payment modal — rendered at root level so it overlays everything */}
      {IS_KASSA && <BetalingModal />}
    </div>
  )
}

/**
 * Alle data in Supabase hangt aan één vestiging (store_id, afgedwongen door RLS).
 * Die vestiging is voor de gebruiker onzichtbaar: we pakken de bestaande, of
 * maken er automatisch één aan bij de eerste login.
 */
async function bepaalVestiging(userId: string): Promise<string | null> {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('stores')
    .select('id')
    .eq('owner_id', userId)
    .eq('aktief', true)
    .order('aangemaakt')
  if (error || !data) return null
  const bekend = localStorage.getItem('pos-device-store')
  const gekozen = data.find((s) => s.id === bekend) ?? data[0]
  if (gekozen) return gekozen.id as string

  const { data: nieuw, error: maakFout } = await supabase
    .from('stores')
    .insert({ naam: 'Foodtruck', aktief: true, owner_id: userId })
    .select('id')
    .single()
  if (maakFout || !nieuw) return null
  return nieuw.id as string
}

export default function App() {
  const currentStoreId    = useAppStore((s) => s.currentStoreId)
  const setCurrentStoreId = useAppStore((s) => s.setCurrentStoreId)
  const { session, laden: authLaden, initialiseer } = useAuthStore()
  const activeMedewerkerId = usePersoneelStore((s) => s.activeMedewerkerId)
  const [poging, setPoging] = useState(0)
  useThema()

  // Restore persisted auth session on first mount
  useEffect(() => {
    void initialiseer()
  }, [initialiseer])

  // Na login: vestiging bepalen (eenmalig; daarna onthouden, ook offline)
  useEffect(() => {
    if (!session || currentStoreId) return
    let actief = true
    void bepaalVestiging(session.user.id).then((id) => {
      if (!actief) return
      if (id) {
        localStorage.setItem('pos-device-store', id)
        setCurrentStoreId(id)
        return
      }
      // Geen verbinding: val terug op wat dit apparaat kent, anders opnieuw proberen
      const bekend = localStorage.getItem('pos-device-store')
      if (bekend) setCurrentStoreId(bekend)
      else setTimeout(() => actief && setPoging((p) => p + 1), 5000)
    })
    return () => { actief = false }
  }, [session, currentStoreId, setCurrentStoreId, poging])

  // Auto-open klantenscherm op 2e scherm als de instelling aan staat
  useEffect(() => {
    if (!currentStoreId || !IS_KASSA) return
    const { klantenschermAutoOpen } = useInstellingenStore.getState()
    // Electron opent/sluit het klantenscherm ook als je later een scherm (los)koppelt
    meldKlantenschermAuto(klantenschermAutoOpen)
    const stop = useInstellingenStore.subscribe((s, vorige) => {
      if (s.klantenschermAutoOpen !== vorige.klantenschermAutoOpen) meldKlantenschermAuto(s.klantenschermAutoOpen)
    })
    if (klantenschermAutoOpen && !isKlantenschermOpen()) {
      void detecteerSchermen().then((aantal) => {
        if (aantal >= 2) void openKlantenscherm()
      })
    }
    return stop
  }, [currentStoreId])

  // Data laden zodra de vestiging bekend is
  // (hier, niet in Layout, zodat medewerkers klaarstaan voor EmployeeSelectPage)
  const sessionUserId = session?.user?.id
  useEffect(() => {
    if (!currentStoreId || !sessionUserId) return
    const storeId = currentStoreId
    laadBeheerData(storeId)
    void useTransactieStore.getState().initialiseer(storeId)

    // Wijzigingen die tijdens een internetstoring op afstand zijn gedaan, mist
    // de realtime-verbinding. Daarom alles opnieuw ophalen zodra internet terug
    // is, als het scherm weer zichtbaar wordt (telefoon) en elke 15 minuten.
    const ververs = () => {
      if (!navigator.onLine) return
      laadBeheerData(storeId)
      if (!IS_KASSA) void useTransactieStore.getState().initialiseer(storeId)
    }
    const bijZichtbaar = () => { if (document.visibilityState === 'visible') ververs() }
    window.addEventListener('online', ververs)
    document.addEventListener('visibilitychange', bijZichtbaar)
    const interval = setInterval(ververs, 15 * 60 * 1000)
    return () => {
      window.removeEventListener('online', ververs)
      document.removeEventListener('visibilitychange', bijZichtbaar)
      clearInterval(interval)
    }
  }, [currentStoreId, sessionUserId])

  if (!supabaseIsConfigured) {
    return (
      <ErrorBoundary>
        <Layout />
      </ErrorBoundary>
    )
  }

  // Still restoring session from localStorage
  if (authLaden) return <LaadScherm />

  // Not logged in → show login
  if (!session) {
    return (
      <ErrorBoundary>
        <LoginPage />
      </ErrorBoundary>
    )
  }

  // Vestiging wordt op de achtergrond bepaald
  if (!currentStoreId) return <LaadScherm />

  // Kassa: eerst een medewerker kiezen (beheer op afstand heeft dat niet nodig)
  if (IS_KASSA && !activeMedewerkerId) {
    return (
      <ErrorBoundary>
        <EmployeeSelectPage />
      </ErrorBoundary>
    )
  }

  return (
    <ErrorBoundary>
      <Layout />
    </ErrorBoundary>
  )
}
