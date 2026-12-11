/**
 * Eigen promotievideo's: uploaden naar Supabase Storage (privé bucket) en
 * lokaal bewaren voor het klantenscherm.
 *
 * Elke video wordt één keer gedownload en in IndexedDB bewaard: daarna speelt
 * hij ook offline en kost hij geen 4G-data meer. IndexedDB staat los van
 * localStorage, dus grote video's kunnen de outbox met verkopen nooit verdringen.
 */
import { supabase } from './supabase'
import { useAppStore } from '../store/useAppStore'
import { toonMelding } from '../store/useMeldingStore'

export const PROMO_BUCKET = 'promo-media'
/** Voorvoegsel in `video_url` voor video's in onze eigen opslag (oude promoties hebben een embed-link) */
const OPSLAG = 'opslag:'
export const MAX_VIDEO_MB = 50

export const isEigenVideo = (url?: string | null): url is string => !!url && url.startsWith(OPSLAG)
const padVan = (url: string) => url.slice(OPSLAG.length)

// ─── uploaden / verwijderen ──────────────────────────────────────────────────

const TOEGESTAAN: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' }

/** Controleert of dit apparaat het bestand kan afspelen (bijv. geen HEVC-iPhonevideo) */
export function kanAfspelen(bestand: File): Promise<{ ok: boolean; duur: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(bestand)
    const v = document.createElement('video')
    v.muted = true
    v.preload = 'metadata'
    const klaar = (ok: boolean) => {
      clearTimeout(timer)
      const duur = Number.isFinite(v.duration) ? v.duration : 0
      v.removeAttribute('src')
      v.load()
      URL.revokeObjectURL(url)
      resolve({ ok, duur })
    }
    const timer = setTimeout(() => klaar(false), 15000)
    v.onloadeddata = () => klaar(v.videoWidth > 0)
    v.onerror = () => klaar(false)
    v.src = url
  })
}

/** Uploadt een video; geeft de waarde voor `videoUrl` terug, of null bij een fout (met melding) */
export async function uploadPromoVideo(bestand: File): Promise<string | null> {
  const storeId = useAppStore.getState().currentStoreId
  if (!supabase || !storeId) { toonMelding('Geen verbinding met de database.', 'fout'); return null }
  if (!navigator.onLine) { toonMelding('Geen internet — een video uploaden kan alleen online.', 'fout'); return null }
  const ext = (bestand.name.split('.').pop() ?? '').toLowerCase()
  const type = bestand.type || TOEGESTAAN[ext]
  if (!type || !Object.values(TOEGESTAAN).includes(type)) {
    toonMelding('Kies een MP4- of WebM-video.', 'fout')
    return null
  }
  if (bestand.size > MAX_VIDEO_MB * 1024 * 1024) {
    toonMelding(`Deze video is te groot (max. ${MAX_VIDEO_MB} MB). Maak hem korter of kleiner.`, 'fout')
    return null
  }
  const pad = `${storeId}/${crypto.randomUUID()}.${ext || 'mp4'}`
  const { error } = await supabase.storage.from(PROMO_BUCKET).upload(pad, bestand, { contentType: type, upsert: false })
  if (error) {
    toonMelding(`Video uploaden mislukt: ${error.message}`, 'fout')
    return null
  }
  return OPSLAG + pad
}

/** Verwijdert een eigen video uit de opslag en de lokale cache (fouten negeren: hooguit een wees-bestand) */
export async function verwijderPromoVideo(url?: string | null): Promise<void> {
  if (!isEigenVideo(url)) return
  const pad = padVan(url)
  try { await supabase?.storage.from(PROMO_BUCKET).remove([pad]) } catch { /* best effort */ }
  try { await idb('readwrite', (s) => s.delete(pad)) } catch { /* best effort */ }
}

// ─── lokale cache (IndexedDB) ────────────────────────────────────────────────

const DB_NAAM = 'pos-video-cache'
const STORE = 'videos'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAAM, 1)
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE) }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function idb<T>(modus: IDBTransactionMode, actie: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then((db) => new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, modus)
    const req = actie(tx.objectStore(STORE))
    tx.oncomplete = () => { db.close(); resolve(req.result) }
    tx.onerror = () => { db.close(); reject(tx.error) }
    tx.onabort = () => { db.close(); reject(tx.error) }
  }))
}

const bezigMetLaden = new Map<string, Promise<Blob | null>>()

/** Haalt de video op: eerst uit de lokale cache, anders één keer downloaden en bewaren */
export function haalPromoVideo(url: string): Promise<Blob | null> {
  const pad = padVan(url)
  const lopend = bezigMetLaden.get(pad)
  if (lopend) return lopend
  const p = (async () => {
    try {
      const lokaal = await idb<Blob | undefined>('readonly', (s) => s.get(pad))
      if (lokaal) return lokaal
    } catch { /* geen IndexedDB: dan direct downloaden */ }
    if (!supabase || !navigator.onLine) return null
    const { data, error } = await supabase.storage.from(PROMO_BUCKET).download(pad)
    if (error || !data) return null
    try { await idb('readwrite', (s) => s.put(data, pad)) } catch { /* opslag vol: volgende keer opnieuw downloaden */ }
    return data
  })().finally(() => bezigMetLaden.delete(pad))
  bezigMetLaden.set(pad, p)
  return p
}

/** Ruimt lokaal bewaarde video's op die niet meer bij een promotie horen */
export async function ruimVideoCacheOp(inGebruik: (string | undefined)[]): Promise<void> {
  const houden = new Set(inGebruik.filter(isEigenVideo).map(padVan))
  try {
    const sleutels = await idb<IDBValidKey[]>('readonly', (s) => s.getAllKeys())
    for (const k of sleutels) if (!houden.has(String(k))) await idb('readwrite', (s) => s.delete(k))
  } catch { /* best effort */ }
}
