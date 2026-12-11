import { useCallback, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import type { Promotie } from '../store/usePromoStore'
import { haalPromoVideo, isEigenVideo } from '../lib/promoVideo'

interface PromoSlideshowProps {
  promoties: Promotie[]
  className?: string
  interval?: number // ms per afbeelding/tekst
}

/** Object-URL van een eigen video (uit de lokale cache of één keer gedownload) */
export function usePromoVideoUrl(videoUrl?: string): { src: string | null; laden: boolean } {
  const [src, setSrc] = useState<string | null>(null)
  const [laden, setLaden] = useState(false)
  useEffect(() => {
    if (!isEigenVideo(videoUrl)) { setSrc(null); return }
    let actief = true
    let objectUrl: string | null = null
    setLaden(true)
    void haalPromoVideo(videoUrl).then((blob) => {
      if (!actief) return
      setLaden(false)
      if (blob) { objectUrl = URL.createObjectURL(blob); setSrc(objectUrl) } else setSrc(null)
    })
    return () => { actief = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [videoUrl])
  return { src, laden }
}

/** Langste tijd dat één video het scherm mag vasthouden (vangnet als 'ended' nooit komt) */
const MAX_VIDEO_MS = 10 * 60 * 1000

function VideoDia({ videoUrl, alleen, onKlaar }: { videoUrl: string; alleen: boolean; onKlaar: () => void }) {
  const { src, laden } = usePromoVideoUrl(videoUrl)

  // Niet beschikbaar (offline en nog nooit gedownload): na een paar seconden door
  useEffect(() => {
    if (laden || src) return
    const t = setTimeout(onKlaar, 3000)
    return () => clearTimeout(t)
  }, [laden, src, onKlaar])

  useEffect(() => {
    if (!src || alleen) return
    const t = setTimeout(onKlaar, MAX_VIDEO_MS)
    return () => clearTimeout(t)
  }, [src, alleen, onKlaar])

  if (!src) {
    return (
      <div className="w-full h-full grid place-items-center bg-black">
        {laden && <Loader2 size={28} className="animate-spin text-white/40" />}
      </div>
    )
  }
  return (
    <video
      key={src}
      src={src}
      autoPlay
      muted
      playsInline
      loop={alleen}
      onEnded={onKlaar}
      onError={onKlaar}
      className="w-full h-full object-cover bg-black"
    />
  )
}

export function PromoSlideshow({
  promoties,
  className = '',
  interval = 8000,
}: PromoSlideshowProps) {
  const actief = promoties.filter((p) => p.actief)
  const n = actief.length
  const [index, setIndex] = useState(0)
  const [fadeIn, setFadeIn] = useState(true)

  // Reset bij een andere lijst
  useEffect(() => {
    setIndex(0)
    setFadeIn(true)
  }, [n])

  const volgende = useCallback(() => {
    if (n <= 1) return
    setFadeIn(false)
    setTimeout(() => {
      setIndex((i) => (i + 1) % n)
      setFadeIn(true)
    }, 600) // gelijk aan de CSS-overgang
  }, [n])

  const promo = n > 0 ? actief[index % n]! : null
  const isVideo = promo?.type === 'video' && isEigenVideo(promo.videoUrl)

  // Afbeelding/tekst: vaste tijd. Eigen video: wacht tot hij is afgelopen.
  useEffect(() => {
    if (n <= 1 || isVideo) return
    const t = setTimeout(volgende, interval)
    return () => clearTimeout(t)
  }, [index, n, isVideo, interval, volgende])

  if (!promo) {
    return (
      <div className={`flex items-center justify-center bg-[var(--fill-3)] ${className}`}>
        <p className="t-subhead text-[var(--label-3)] select-none">Geen promoties</p>
      </div>
    )
  }

  return (
    <div className={`relative overflow-hidden bg-black ${className}`}>
      <div
        className="absolute inset-0"
        style={{
          opacity: fadeIn ? 1 : 0,
          transition: 'opacity 600ms ease-in-out',
        }}
      >
        {promo.type === 'afbeelding' && promo.afbeelding && (
          <img src={promo.afbeelding} alt="promotie" className="w-full h-full object-cover" />
        )}

        {/* Eigen video (uit onze opslag, lokaal bewaard) */}
        {isVideo && (
          <VideoDia key={promo.id} videoUrl={promo.videoUrl!} alleen={n === 1} onKlaar={volgende} />
        )}

        {/* Oude promoties met een embed-link (YouTube/Vimeo) */}
        {promo.type === 'video' && !isVideo && promo.videoUrl && (
          <iframe src={promo.videoUrl} className="w-full h-full border-0" allow="autoplay; muted" allowFullScreen />
        )}

        {promo.type === 'tekst' && (
          <div
            className="w-full h-full flex items-center justify-center p-8 text-center"
            style={{
              backgroundColor: promo.achtergrondKleur || '#1e293b',
              color: promo.tekstKleur || '#ffffff',
            }}
          >
            <p className="text-[44px] font-bold leading-[1.1] tracking-[-0.03em] whitespace-pre-wrap break-words max-w-[min(42rem,54vw)]">
              {promo.tekst || ''}
            </p>
          </div>
        )}
      </div>

      {n > 1 && (
        <div className="absolute bottom-8 left-0 right-0 flex justify-center gap-1.5 pointer-events-none">
          {actief.map((p, i) => (
            <span
              key={p.id}
              className={`h-1.5 rounded-full transition-all duration-300 ${i === index % n ? 'bg-white w-4' : 'bg-white/40 w-1.5'}`}
            />
          ))}
        </div>
      )}
    </div>
  )
}
