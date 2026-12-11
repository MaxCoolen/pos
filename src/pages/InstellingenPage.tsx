import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Building2, Receipt, Users, Megaphone, SlidersHorizontal, Sun, Moon, SunMoon,
  Upload, Plus, Trash2, Image as ImageIcon, Video, Type, MonitorPlay, CreditCard,
  ChevronRight, Check, Shield, Palette, Info, Printer, Inbox, Loader2,
} from 'lucide-react'
import {
  lijstPrinters, openLade, printTestbon, printenOndersteund, type PrinterInfo,
} from '../lib/printer'
import {
  MAX_VIDEO_MB, isEigenVideo, kanAfspelen, uploadPromoVideo, verwijderPromoVideo,
} from '../lib/promoVideo'
import { usePromoVideoUrl } from '../components/PromoSlideshow'
import { openKlantenscherm, isKlantenschermOpen } from '../utils/schermBeheer'
import { getKassaTerminalId, setKassaTerminalId as slaKassaTerminalIdOp, TERMINAL_ID_RE } from '../utils/kassaInstellingen'
import { verkleinAfbeelding } from '../utils/afbeelding'
import { useInstellingenStore } from '../store/useInstellingenStore'
import { usePersoneelStore, MEDEWERKER_KLEUREN, type Medewerker, type MedewerkerRol } from '../store/usePersoneelStore'
import { usePromoStore, PROMO_KLEUREN, type Promotie, type PromotieType } from '../store/usePromoStore'
import { toonMelding } from '../store/useMeldingStore'
import { haalTerminalsOp } from '../lib/mollie'
import { IS_KASSA } from '../lib/modus'
import { BonView } from '../components/BonView'
import {
  Avatar, Badge, Button, EmptyState, IconButton, PageHeader, Row, Section,
  Segmented, Sheet, SheetHeader, TextField, Toggle,
} from '../components/ui'
import type { BonData } from '../types'

// ─── navigatie ────────────────────────────────────────────────────────────────

type TabId = 'bedrijf' | 'bon' | 'medewerkers' | 'promoties' | 'kassa' | 'weergave'

const TABS: { id: TabId; label: string; icon: typeof Building2; kleur: string }[] = [
  { id: 'bedrijf',     label: 'Bedrijf',                         icon: Building2,         kleur: '#007AFF' },
  { id: 'bon',         label: 'Bon',                             icon: Receipt,           kleur: '#FF9500' },
  { id: 'medewerkers', label: 'Medewerkers',                     icon: Users,             kleur: '#34C759' },
  { id: 'promoties',   label: 'Klantenscherm',                   icon: Megaphone,         kleur: '#AF52DE' },
  { id: 'kassa',       label: IS_KASSA ? 'Kassa & betalen' : 'BTW', icon: SlidersHorizontal, kleur: '#8E8E93' },
  { id: 'weergave',    label: 'Weergave',                        icon: Palette,           kleur: '#5856D6' },
]

function TabIcoon({ icon: Icon, kleur }: { icon: typeof Building2; kleur: string }) {
  return (
    <span className="w-[30px] h-[30px] rounded-[8px] grid place-items-center text-white shrink-0" style={{ background: kleur }}>
      <Icon size={17} strokeWidth={2.2} />
    </span>
  )
}

// ─── kleine bouwstenen ────────────────────────────────────────────────────────

/** Invoerrij: label links, veld rechts (stapelt op smalle schermen) */
function VeldRij({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-4 px-4 py-2.5 min-h-[54px]">
      <span className="t-callout text-[var(--label)] sm:w-40 shrink-0">{label}</span>
      <span className="flex-1 min-w-0">{children}</span>
    </label>
  )
}

const veldCls = 'w-full !bg-transparent !border-0 !px-0 sm:text-right focus:!bg-transparent'

function Label({ children }: { children: ReactNode }) {
  return <p className="t-overline mb-2">{children}</p>
}

function Kleurkiezer({ kleuren, waarde, onKies }: { kleuren: string[]; waarde: string; onKies: (k: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2.5">
      {kleuren.map((k) => (
        <button
          key={k}
          type="button"
          aria-label={k}
          onClick={() => onKies(k)}
          className="press w-9 h-9 rounded-full grid place-items-center"
          style={{ background: k, boxShadow: waarde === k ? `0 0 0 3px var(--surface), 0 0 0 5px ${k}` : 'inset 0 0 0 0.5px rgba(0,0,0,0.12)' }}
        >
          {waarde === k && <Check size={16} strokeWidth={3} className="text-white mix-blend-difference" />}
        </button>
      ))}
    </div>
  )
}

/** Verwijderknop die eerst om bevestiging vraagt (tweede tik) */
function VerwijderKnop({ onBevestig }: { onBevestig: () => void }) {
  const [zeker, setZeker] = useState(false)
  if (zeker) {
    return (
      <Button size="sm" variant="destructive" onClick={() => { setZeker(false); onBevestig() }} onBlur={() => setZeker(false)} autoFocus>
        Verwijderen
      </Button>
    )
  }
  return (
    <IconButton label="Verwijderen" onClick={() => setZeker(true)} className="!bg-transparent hover:!bg-[var(--red-tint)] hover:!text-[var(--red)]">
      <Trash2 size={17} />
    </IconButton>
  )
}

// ─── bedrijf ──────────────────────────────────────────────────────────────────

function BedrijfTab() {
  const s = useInstellingenStore()
  const { update } = s
  const ref = useRef<HTMLInputElement>(null)

  async function kiesLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const bestand = e.target.files?.[0]
    e.target.value = ''
    if (!bestand) return
    try {
      update({ logo: await verkleinAfbeelding(bestand, 512, 'image/png') })
    } catch (err) {
      toonMelding((err as Error).message, 'fout')
    }
  }

  return (
    <div className="space-y-8">
      <Section title="Logo" footer="Staat op de bon, het klantenscherm en in de zijbalk. PNG met transparante achtergrond werkt het mooist.">
        <div className="flex items-center gap-4 p-4">
          <div className="w-20 h-20 rounded-[18px] bg-[var(--fill-3)] grid place-items-center overflow-hidden shrink-0">
            {s.logo
              ? <img src={s.logo} alt="Logo" className="max-w-full max-h-full object-contain p-2" />
              : <ImageIcon size={26} className="text-[var(--label-4)]" />}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="tinted" onClick={() => ref.current?.click()}>
              <Upload size={16} /> {s.logo ? 'Vervangen' : 'Uploaden'}
            </Button>
            {s.logo && <Button variant="plain" className="!text-[var(--red)]" onClick={() => update({ logo: null })}>Verwijderen</Button>}
          </div>
          <input ref={ref} type="file" accept="image/*" className="hidden" onChange={(e) => void kiesLogo(e)} />
        </div>
      </Section>

      <Section title="Bedrijfsgegevens" footer="Deze gegevens staan bovenaan elke bon.">
        <VeldRij label="Naam"><TextField className={veldCls} value={s.bedrijfsnaam} onChange={(e) => update({ bedrijfsnaam: e.target.value })} placeholder="Mijn foodtruck" /></VeldRij>
        <VeldRij label="Adres"><TextField className={veldCls} value={s.adres} onChange={(e) => update({ adres: e.target.value })} placeholder="Straatnaam 1" /></VeldRij>
        <VeldRij label="Postcode"><TextField className={veldCls} value={s.postcode} onChange={(e) => update({ postcode: e.target.value })} placeholder="1234 AB" /></VeldRij>
        <VeldRij label="Plaats"><TextField className={veldCls} value={s.plaats} onChange={(e) => update({ plaats: e.target.value })} placeholder="Amsterdam" /></VeldRij>
        <VeldRij label="Telefoon"><TextField className={veldCls} type="tel" value={s.telefoon} onChange={(e) => update({ telefoon: e.target.value })} placeholder="+31 6 00000000" /></VeldRij>
        <VeldRij label="E-mail"><TextField className={veldCls} type="email" value={s.email} onChange={(e) => update({ email: e.target.value })} placeholder="info@bedrijf.nl" /></VeldRij>
      </Section>

      <Section title="Fiscaal">
        <VeldRij label="Btw-nummer"><TextField className={`${veldCls} tabular-nums`} value={s.btwNummer} onChange={(e) => update({ btwNummer: e.target.value })} placeholder="NL000000000B01" /></VeldRij>
        <VeldRij label="KvK-nummer"><TextField className={`${veldCls} tabular-nums`} value={s.kvkNummer} onChange={(e) => update({ kvkNummer: e.target.value })} placeholder="12345678" /></VeldRij>
      </Section>
    </div>
  )
}

// ─── bon ──────────────────────────────────────────────────────────────────────

const VOORBEELD_BON: BonData = {
  transactieId: 'VOORBEELD',
  tijdstip: new Date().toISOString(),
  regels: [
    { naam: 'Kipburger', categorie: 'Burgers', aantal: 2, prijs: 8.5 },
    { naam: 'Friet groot', categorie: 'Friet', aantal: 1, prijs: 4.25, subRegels: [{ naam: '+ Mayonaise', prijs: 0.75 }] },
    { naam: 'Cola', categorie: 'Dranken', aantal: 2, prijs: 3 },
  ],
  kortingRegels: [],
  totaalVoorKorting: 27.25,
  totaalNaKorting: 27.25,
  btw: 2.25,
  betaalmethode: 'pin',
  medewerker: 'Sanne',
}

function geldigeUrl(url: string) {
  if (!url.trim()) return true
  try { new URL(url); return true } catch { return false }
}

function BonTab() {
  const { bonHeader, bonFooter, bonQrUrl, update } = useInstellingenStore()
  const qrFout = !!bonQrUrl && !geldigeUrl(bonQrUrl)
  const veld = 'w-full rounded-[12px] bg-[var(--fill-3)] px-3.5 py-3 t-callout text-[var(--label)] placeholder:text-[var(--label-4)] outline-none border border-transparent focus:border-[var(--accent)] focus:bg-[var(--surface)] transition-colors resize-none'

  return (
    <div className="grid xl:grid-cols-[1fr_340px] gap-8 items-start">
      <div className="card p-5 space-y-5">
        <div>
          <Label>Koptekst</Label>
          <textarea rows={2} value={bonHeader} onChange={(e) => update({ bonHeader: e.target.value })} className={veld} placeholder="Bijv. Welkom bij de foodtruck!" />
        </div>
        <div>
          <Label>Voettekst</Label>
          <textarea rows={2} value={bonFooter} onChange={(e) => update({ bonFooter: e.target.value })} className={veld} placeholder="Bedankt voor uw bezoek!" />
        </div>
        <div>
          <Label>QR-code onderaan de bon</Label>
          <TextField
            type="url"
            value={bonQrUrl}
            onChange={(e) => update({ bonQrUrl: e.target.value })}
            placeholder="https://jouwwebsite.nl"
            className={`w-full ${qrFout ? '!border-[var(--red-bright)]' : ''}`}
          />
          <p className={`t-footnote mt-1.5 ${qrFout ? 'text-[var(--red)]' : 'text-[var(--label-3)]'}`}>
            {qrFout ? 'Vul een volledige link in, bijv. https://jouwwebsite.nl' : 'Bijvoorbeeld je website, Instagram of een reviewpagina. Leeg = geen QR-code.'}
          </p>
        </div>
      </div>

      <div className="xl:sticky xl:top-0">
        <p className="t-overline px-1 mb-2">Voorbeeld</p>
        <div className="rounded-[20px] bg-white p-5 max-h-[70vh] overflow-y-auto scroll-thin" style={{ boxShadow: 'var(--shadow-float)' }}>
          <BonView bon={VOORBEELD_BON} />
        </div>
      </div>
    </div>
  )
}

// ─── medewerkers ──────────────────────────────────────────────────────────────

type MedewerkerForm = { naam: string; initialen: string; kleur: string; rol: MedewerkerRol }

function maakInitialen(naam: string) {
  const delen = naam.trim().split(/\s+/).filter(Boolean)
  if (delen.length >= 2) return (delen[0]![0]! + delen[delen.length - 1]![0]!).toUpperCase()
  return naam.trim().slice(0, 2).toUpperCase()
}

function MedewerkerSheet({ bestaand, onSluit }: { bestaand: Medewerker | null; onSluit: () => void }) {
  const { medewerkers, voegMedewerkerToe, updateMedewerker } = usePersoneelStore()
  const [form, setForm] = useState<MedewerkerForm>(() => bestaand
    ? { naam: bestaand.naam, initialen: bestaand.initialen, kleur: bestaand.kleur, rol: bestaand.rol }
    : { naam: '', initialen: '', kleur: MEDEWERKER_KLEUREN[medewerkers.length % MEDEWERKER_KLEUREN.length]!, rol: 'medewerker' })
  const [initialenHandmatig, setInitialenHandmatig] = useState(!!bestaand)
  const [bezig, setBezig] = useState(false)

  async function opslaan() {
    if (!form.naam.trim() || bezig) return
    setBezig(true)
    const data = { ...form, naam: form.naam.trim(), initialen: form.initialen || maakInitialen(form.naam) }
    const ok = bestaand ? await updateMedewerker(bestaand.id, data) : await voegMedewerkerToe(data)
    setBezig(false)
    if (ok) onSluit()
  }

  return (
    <Sheet onClose={onSluit} width={460} label="Medewerker">
      <SheetHeader title={bestaand ? 'Medewerker bewerken' : 'Nieuwe medewerker'} onClose={onSluit} />
      <form className="px-6 pb-6 space-y-5 overflow-y-auto" onSubmit={(e) => { e.preventDefault(); void opslaan() }}>
        <div className="flex flex-col items-center py-2">
          <Avatar naam={form.naam || 'Nieuw'} initialen={form.initialen || maakInitialen(form.naam) || '?'} kleur={form.kleur} size={80} />
        </div>
        <div className="grid grid-cols-[1fr_96px] gap-3">
          <div>
            <Label>Naam</Label>
            <TextField
              autoFocus
              className="w-full"
              placeholder="Voor- en achternaam"
              value={form.naam}
              onChange={(e) => {
                const naam = e.target.value
                setForm((f) => ({ ...f, naam, initialen: initialenHandmatig ? f.initialen : maakInitialen(naam) }))
              }}
            />
          </div>
          <div>
            <Label>Initialen</Label>
            <TextField
              className="w-full text-center"
              maxLength={3}
              value={form.initialen}
              onChange={(e) => { setInitialenHandmatig(true); setForm((f) => ({ ...f, initialen: e.target.value.toUpperCase() })) }}
            />
          </div>
        </div>
        <div>
          <Label>Kleur</Label>
          <Kleurkiezer kleuren={MEDEWERKER_KLEUREN} waarde={form.kleur} onKies={(kleur) => setForm((f) => ({ ...f, kleur }))} />
        </div>
        <div>
          <Label>Rol</Label>
          <Segmented
            value={form.rol}
            onChange={(rol) => setForm((f) => ({ ...f, rol }))}
            options={[{ value: 'medewerker', label: 'Medewerker' }, { value: 'admin', label: 'Beheerder' }]}
          />
        </div>
        <Button type="submit" variant="primary" size="lg" full disabled={!form.naam.trim() || bezig}>
          {bezig ? 'Opslaan…' : 'Opslaan'}
        </Button>
      </form>
    </Sheet>
  )
}

function MedewerkersTab() {
  const { medewerkers, verwijderMedewerker } = usePersoneelStore()
  const [sheet, setSheet] = useState<{ m: Medewerker | null } | null>(null)

  return (
    <>
      <Section
        title={`${medewerkers.length} ${medewerkers.length === 1 ? 'medewerker' : 'medewerkers'}`}
        footer="Elke medewerker heeft op de kassa een eigen bestelling. Wisselen kan via de zijbalk."
      >
        {medewerkers.length === 0 ? (
          <EmptyState icon={<Users size={28} />} title="Nog geen medewerkers" />
        ) : medewerkers.map((m) => (
          <div key={m.id} className="flex items-center gap-3 px-4 min-h-[64px]">
            <button type="button" onClick={() => setSheet({ m })} className="flex-1 min-w-0 flex items-center gap-3 py-2.5 text-left">
              <Avatar naam={m.naam} initialen={m.initialen} kleur={m.kleur} size={40} />
              <span className="flex-1 min-w-0">
                <span className="block t-headline text-[var(--label)] truncate">{m.naam}</span>
                <span className="block t-footnote text-[var(--label-3)]">{m.rol === 'admin' ? 'Beheerder' : 'Medewerker'}</span>
              </span>
              {m.rol === 'admin' && <Badge tone="accent"><Shield size={11} /> Beheer</Badge>}
              <ChevronRight size={18} className="text-[var(--label-4)]" />
            </button>
            <VerwijderKnop onBevestig={() => void verwijderMedewerker(m.id)} />
          </div>
        ))}
        <button type="button" onClick={() => setSheet({ m: null })} className="w-full flex items-center gap-3 px-4 h-[54px] text-[var(--accent-text)] hover:bg-[var(--fill-3)] transition-colors">
          <span className="w-10 grid place-items-center"><Plus size={20} /></span>
          <span className="t-callout font-medium">Medewerker toevoegen</span>
        </button>
      </Section>
      {sheet && <MedewerkerSheet bestaand={sheet.m} onSluit={() => setSheet(null)} />}
    </>
  )
}

// ─── promoties (klantenscherm) ────────────────────────────────────────────────

type PromoForm = { type: PromotieType; afbeelding: string; videoUrl: string; tekst: string; achtergrondKleur: string; tekstKleur: string }

const TYPE_LABEL: Record<PromotieType, string> = { afbeelding: 'Afbeelding', video: 'Video', tekst: 'Tekst' }
const TYPE_ICOON: Record<PromotieType, typeof Type> = { afbeelding: ImageIcon, video: Video, tekst: Type }

/** Voorbeeld van een al opgeslagen eigen video */
function OpgeslagenVideo({ videoUrl }: { videoUrl: string }) {
  const { src, laden } = usePromoVideoUrl(videoUrl)
  if (src) return <video src={src} autoPlay muted loop playsInline className="w-full h-full object-cover bg-black" />
  return (
    <span className="t-subhead text-[var(--label-3)] flex items-center gap-2">
      <Video size={18} /> {laden ? 'Video laden…' : 'Video niet beschikbaar (offline?)'}
    </span>
  )
}

function PromoSheet({ bestaand, onSluit }: { bestaand: Promotie | null; onSluit: () => void }) {
  const { voegToe, update } = usePromoStore()
  const [form, setForm] = useState<PromoForm>(() => bestaand
    ? { type: bestaand.type, afbeelding: bestaand.afbeelding ?? '', videoUrl: bestaand.videoUrl ?? '', tekst: bestaand.tekst ?? '', achtergrondKleur: bestaand.achtergrondKleur, tekstKleur: bestaand.tekstKleur }
    : { type: 'tekst', afbeelding: '', videoUrl: '', tekst: '', achtergrondKleur: PROMO_KLEUREN[1]!.bg, tekstKleur: PROMO_KLEUREN[1]!.tekst })
  const [bezig, setBezig] = useState<'' | 'opslaan' | 'uploaden' | 'controleren'>('')
  const ref = useRef<HTMLInputElement>(null)
  const videoRef = useRef<HTMLInputElement>(null)

  // Gekozen (nog niet geüploade) video + voorbeeld
  const [video, setVideo] = useState<{ bestand: File; url: string; duur: number } | null>(null)
  useEffect(() => () => { if (video) URL.revokeObjectURL(video.url) }, [video])

  const isOudeLink = form.type === 'video' && !!form.videoUrl && !isEigenVideo(form.videoUrl)
  const kanOpslaan =
    (form.type === 'tekst' && form.tekst.trim()) ||
    (form.type === 'afbeelding' && form.afbeelding) ||
    (form.type === 'video' && (video || isEigenVideo(form.videoUrl)))

  async function kiesVideo(e: React.ChangeEvent<HTMLInputElement>) {
    const bestand = e.target.files?.[0]
    e.target.value = ''
    if (!bestand) return
    if (bestand.size > MAX_VIDEO_MB * 1024 * 1024) {
      toonMelding(`Deze video is ${Math.round(bestand.size / 1024 / 1024)} MB; het maximum is ${MAX_VIDEO_MB} MB. Maak hem korter of exporteer hem kleiner.`, 'fout')
      return
    }
    setBezig('controleren')
    const { ok, duur } = await kanAfspelen(bestand)
    setBezig('')
    if (!ok) {
      toonMelding('Deze video kan niet worden afgespeeld. Gebruik MP4 (H.264). iPhone: Instellingen → Camera → Formaten → "Meest compatibel".', 'fout')
      return
    }
    setVideo({ bestand, url: URL.createObjectURL(bestand), duur })
  }

  async function kiesAfbeelding(e: React.ChangeEvent<HTMLInputElement>) {
    const bestand = e.target.files?.[0]
    e.target.value = ''
    if (!bestand) return
    try {
      const afbeelding = await verkleinAfbeelding(bestand, 1600)
      setForm((f) => ({ ...f, afbeelding }))
    } catch (err) {
      toonMelding((err as Error).message, 'fout')
    }
  }

  async function opslaan() {
    if (!kanOpslaan || bezig) return
    const basis: Omit<Promotie, 'id'> = {
      type: form.type,
      achtergrondKleur: form.achtergrondKleur,
      tekstKleur: form.tekstKleur,
      actief: bestaand?.actief ?? true,
    }
    if (form.type === 'afbeelding') basis.afbeelding = form.afbeelding
    if (form.type === 'tekst') basis.tekst = form.tekst

    // Nieuwe video eerst uploaden; mislukt het opslaan daarna, dan het bestand weer opruimen
    let geupload: string | null = null
    if (form.type === 'video') {
      if (video) {
        setBezig('uploaden')
        geupload = await uploadPromoVideo(video.bestand)
        if (!geupload) { setBezig(''); return }
        basis.videoUrl = geupload
      } else {
        basis.videoUrl = form.videoUrl
      }
    } else if (bestaand?.videoUrl) {
      basis.videoUrl = '' // geen video meer: oude bestand wordt opgeruimd
    }

    setBezig('opslaan')
    const ok = bestaand ? await update(bestaand.id, basis) : await voegToe(basis)
    setBezig('')
    if (!ok && geupload) void verwijderPromoVideo(geupload)
    if (ok) onSluit()
  }

  return (
    <Sheet onClose={onSluit} dismissable={bezig !== 'uploaden'} width={520} label="Promotie">
      <SheetHeader title={bestaand ? 'Promotie bewerken' : 'Nieuwe promotie'} subtitle="Wordt getoond op het klantenscherm" onClose={bezig === 'uploaden' ? undefined : onSluit} />
      <div className="px-6 pb-6 space-y-5 overflow-y-auto">
        <Segmented
          value={form.type}
          onChange={(type) => setForm((f) => ({ ...f, type }))}
          options={(['tekst', 'afbeelding', 'video'] as const).map((t) => ({ value: t, label: TYPE_LABEL[t] }))}
        />

        {/* Live voorbeeld in 16:9 */}
        <div className="aspect-video rounded-[18px] overflow-hidden grid place-items-center bg-[var(--fill-3)]">
          {form.type === 'tekst' && (
            <div className="w-full h-full grid place-items-center p-6 text-center" style={{ background: form.achtergrondKleur, color: form.tekstKleur }}>
              <p className="text-[26px] leading-[1.15] font-bold tracking-[-0.025em] whitespace-pre-wrap break-words">{form.tekst || 'Jouw tekst'}</p>
            </div>
          )}
          {form.type === 'afbeelding' && (form.afbeelding
            ? <img src={form.afbeelding} alt="" className="w-full h-full object-cover" />
            : <Button variant="tinted" onClick={() => ref.current?.click()}><Upload size={16} /> Afbeelding kiezen</Button>)}
          {form.type === 'video' && (
            video
              ? <video src={video.url} autoPlay muted loop playsInline className="w-full h-full object-cover bg-black" />
              : isEigenVideo(form.videoUrl)
              ? <OpgeslagenVideo videoUrl={form.videoUrl} />
              : (
                <Button variant="tinted" disabled={bezig !== ''} onClick={() => videoRef.current?.click()}>
                  {bezig === 'controleren' ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />} Video kiezen
                </Button>
              )
          )}
        </div>

        {form.type === 'tekst' && (
          <>
            <div>
              <Label>Tekst</Label>
              <textarea
                rows={2}
                autoFocus
                value={form.tekst}
                onChange={(e) => setForm((f) => ({ ...f, tekst: e.target.value }))}
                placeholder="Vandaag: 6 wings voor €4"
                className="w-full rounded-[12px] bg-[var(--fill-3)] px-3.5 py-3 t-callout text-[var(--label)] placeholder:text-[var(--label-4)] outline-none border border-transparent focus:border-[var(--accent)] resize-none"
              />
            </div>
            <div>
              <Label>Achtergrond</Label>
              <Kleurkiezer
                kleuren={PROMO_KLEUREN.map((k) => k.bg)}
                waarde={form.achtergrondKleur}
                onKies={(bg) => setForm((f) => ({ ...f, achtergrondKleur: bg, tekstKleur: PROMO_KLEUREN.find((k) => k.bg === bg)?.tekst ?? '#fff' }))}
              />
            </div>
          </>
        )}
        {form.type === 'afbeelding' && form.afbeelding && (
          <Button variant="gray" onClick={() => ref.current?.click()}><Upload size={16} /> Andere afbeelding</Button>
        )}
        {form.type === 'video' && (
          <div className="space-y-3">
            {isOudeLink && (
              <p className="t-footnote px-3 py-2 rounded-[10px] bg-[var(--orange-tint)] text-[var(--label-2)]">
                Deze promotie gebruikt nog een oude video-link. Kies een eigen videobestand om hem te vervangen.
              </p>
            )}
            {video && (
              <p className="t-subhead text-[var(--label-2)] tabular-nums truncate">
                {video.bestand.name} · {(video.bestand.size / 1024 / 1024).toFixed(1)} MB
                {video.duur > 0 ? ` · ${Math.floor(video.duur / 60)}:${String(Math.round(video.duur % 60)).padStart(2, '0')}` : ''}
              </p>
            )}
            {(video || isEigenVideo(form.videoUrl)) && (
              <Button variant="gray" disabled={bezig !== ''} onClick={() => videoRef.current?.click()}><Upload size={16} /> Andere video</Button>
            )}
            <p className="t-footnote text-[var(--label-3)]">
              MP4 (H.264), maximaal {MAX_VIDEO_MB} MB. Zonder geluid, speelt helemaal af en gaat dan door naar de volgende promotie.
              De kassa bewaart de video na één keer downloaden, dus hij speelt ook zonder internet.
            </p>
          </div>
        )}
        <input ref={ref} type="file" accept="image/*" className="hidden" onChange={(e) => void kiesAfbeelding(e)} />
        <input ref={videoRef} type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.m4v,.webm,.mov" className="hidden" onChange={(e) => void kiesVideo(e)} />

        <Button variant="primary" size="lg" full disabled={!kanOpslaan || bezig !== ''} onClick={() => void opslaan()}>
          {bezig === 'uploaden'
            ? <><Loader2 size={18} className="animate-spin" /> Video uploaden… (kan even duren)</>
            : bezig === 'opslaan' ? 'Opslaan…' : 'Opslaan'}
        </Button>
      </div>
    </Sheet>
  )
}

function PromotiesTab() {
  const { promoties, verwijder, toggleActief } = usePromoStore()
  const [sheet, setSheet] = useState<{ p: Promotie | null } | null>(null)

  return (
    <>
      <Section
        title="Promoties"
        footer="Actieve promoties wisselen elkaar af op het klantenscherm zolang er geen bestelling is, en naast de bestelling."
      >
        {promoties.length === 0 ? (
          <EmptyState icon={<Megaphone size={28} />} title="Nog geen promoties" text="Zonder promoties toont het klantenscherm je logo en een welkomstekst." />
        ) : promoties.map((p) => {
          const Icon = TYPE_ICOON[p.type]
          return (
            <div key={p.id} className="flex items-center gap-3 px-4 min-h-[68px]">
              <button type="button" onClick={() => setSheet({ p })} className={`flex-1 min-w-0 flex items-center gap-3 py-2.5 text-left transition-opacity ${p.actief ? '' : 'opacity-45'}`}>
                <span className="w-[72px] h-[44px] rounded-[10px] overflow-hidden grid place-items-center shrink-0 bg-[var(--fill-3)]">
                  {p.type === 'afbeelding' && p.afbeelding
                    ? <img src={p.afbeelding} alt="" className="w-full h-full object-cover" />
                    : p.type === 'tekst'
                    ? <span className="w-full h-full grid place-items-center text-[11px] font-bold px-1 truncate" style={{ background: p.achtergrondKleur, color: p.tekstKleur }}>{p.tekst?.slice(0, 14) || 'Aa'}</span>
                    : <Icon size={18} className="text-[var(--label-3)]" />}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block t-headline text-[var(--label)] truncate">
                    {p.type === 'tekst' ? (p.tekst || 'Tekst') : TYPE_LABEL[p.type]}
                  </span>
                  <span className="block t-footnote text-[var(--label-3)] truncate">
                    {p.type === 'video' ? (isEigenVideo(p.videoUrl) ? 'Eigen video' : 'Oude video-link — vervang door een eigen video') : TYPE_LABEL[p.type]}
                  </span>
                </span>
              </button>
              <Toggle on={p.actief} onChange={() => void toggleActief(p.id)} label="Actief" />
              <VerwijderKnop onBevestig={() => void verwijder(p.id)} />
            </div>
          )
        })}
        <button type="button" onClick={() => setSheet({ p: null })} className="w-full flex items-center gap-3 px-4 h-[54px] text-[var(--accent-text)] hover:bg-[var(--fill-3)] transition-colors">
          <span className="w-[72px] grid place-items-center"><Plus size={20} /></span>
          <span className="t-callout font-medium">Promotie toevoegen</span>
        </button>
      </Section>
      {sheet && <PromoSheet bestaand={sheet.p} onSluit={() => setSheet(null)} />}
    </>
  )
}

// ─── kassa & betalen ──────────────────────────────────────────────────────────

function TerminalSectie() {
  const [terminalId, setTerminalId] = useState(getKassaTerminalId())
  const [terminals, setTerminals] = useState<{ id: string; description: string; brand: string; model: string }[]>([])
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState<string | null>(null)
  const opgeslagen = getKassaTerminalId()

  async function zoek() {
    setBezig(true); setFout(null)
    try {
      const lijst = await haalTerminalsOp()
      setTerminals(lijst)
      if (lijst.length === 0) setFout('Geen terminals gevonden in je Mollie-account.')
    } catch (e) {
      setFout((e as Error).message)
    } finally {
      setBezig(false)
    }
  }

  function kies(id: string) {
    if (/^(test|live)_/i.test(id)) {
      setTerminalId('')
      setFout('Dit is een Mollie API-sleutel, geen terminal-ID. De sleutel hoort niet in de app: die staat veilig op de server (Supabase-secret MOLLIE_API_KEY). Kies hierboven een terminal via "Terminals zoeken".')
      return
    }
    if (!TERMINAL_ID_RE.test(id)) {
      setFout('Een terminal-ID begint met "term_", bijvoorbeeld term_7MgL4wea46qkRcoTZjWEH.')
      return
    }
    setFout(null)
    setTerminalId(id)
    slaKassaTerminalIdOp(id)
    toonMelding('Betaalterminal opgeslagen voor deze kassa.', 'succes')
  }

  return (
    <Section
      title="Betaalterminal"
      footer="Alleen voor dit apparaat. Zonder vaste terminal vraagt de kassa bij elke pinbetaling welke terminal je wilt gebruiken."
    >
      <Row label="Gekoppelde terminal" detail={opgeslagen ? <span className="tabular-nums">{opgeslagen}</span> : 'Nog niet ingesteld'}>
        <Button size="sm" variant="tinted" onClick={() => void zoek()} disabled={bezig}>
          <CreditCard size={15} /> {bezig ? 'Zoeken…' : 'Terminals zoeken'}
        </Button>
      </Row>
      {fout && <p className="px-4 py-3 t-footnote text-[var(--red)]">{fout}</p>}
      {terminals.map((t) => (
        <Row key={t.id} label={t.description || t.brand || 'Terminal'} detail={`${t.brand} ${t.model} · ${t.id}`} onClick={() => kies(t.id)}>
          {terminalId === t.id && <Check size={20} className="text-[var(--accent)]" strokeWidth={2.6} />}
        </Row>
      ))}
      <VeldRij label="Terminal-ID (term_…)">
        <span className="flex gap-2">
          <TextField className="flex-1 tabular-nums" placeholder="term_xxxxxxxx" value={terminalId} onChange={(e) => setTerminalId(e.target.value.trim())} />
          <Button variant="gray" onClick={() => kies(terminalId)} disabled={terminalId === opgeslagen}>Opslaan</Button>
        </span>
      </VeldRij>
    </Section>
  )
}

function KassaTab() {
  const { btwStandaard, categorieReset, geluid, klantenschermAutoOpen, update } = useInstellingenStore()
  const [geopend, setGeopend] = useState(false)

  return (
    <div className="space-y-8">
      <Section title="Btw" footer="Het tarief dat nieuwe producten standaard krijgen. Per product aan te passen.">
        <Row label="Standaard btw-tarief">
          <div className="w-40">
            <Segmented value={String(btwStandaard)} onChange={(v) => update({ btwStandaard: Number(v) as 9 | 21 })} options={[{ value: '9', label: '9%' }, { value: '21', label: '21%' }]} />
          </div>
        </Row>
      </Section>

      {IS_KASSA && (
        <>
          <Section title="Verkopen" footer="Deze instellingen gelden alleen voor deze kassa.">
            <Row label="Na afrekenen terug naar Alles" detail="Zet het categoriefilter terug na elke verkoop">
              <Toggle on={categorieReset} onChange={(v) => update({ categorieReset: v })} />
            </Row>
            <Row label="Klikgeluid" detail="Kort geluidje bij het toevoegen van een product">
              <Toggle on={geluid} onChange={(v) => update({ geluid: v })} />
            </Row>
          </Section>

          <Section title="Klantenscherm">
            <Row label="Automatisch openen" detail="Bij opstarten en zodra je een tweede scherm aansluit; sluit vanzelf als het scherm loskomt">
              <Toggle on={klantenschermAutoOpen} onChange={(v) => update({ klantenschermAutoOpen: v })} />
            </Row>
            <Row label="Nu openen" detail={isKlantenschermOpen() ? 'Het klantenscherm is open' : 'Open het op het tweede scherm'}>
              <Button
                size="sm"
                variant={geopend ? 'gray' : 'tinted'}
                onClick={() => { void openKlantenscherm(); setGeopend(true); setTimeout(() => setGeopend(false), 2000) }}
              >
                {geopend ? <><Check size={15} /> Geopend</> : <><MonitorPlay size={15} /> Openen</>}
              </Button>
            </Row>
          </Section>

          <PrinterSectie />
          <TerminalSectie />
        </>
      )}
    </div>
  )
}

// ─── bonprinter ───────────────────────────────────────────────────────────────

function PrinterSectie() {
  const { bonprinter, bonBreedte, kassaladeAuto, update } = useInstellingenStore()
  const [printers, setPrinters] = useState<PrinterInfo[] | null>(null)
  const [bezig, setBezig] = useState<'' | 'zoek' | 'test' | 'lade'>('')

  useEffect(() => {
    if (printenOndersteund()) void lijstPrinters().then(setPrinters)
  }, [])

  if (!printenOndersteund()) {
    return (
      <Section title="Bonprinter" footer="Printen naar de bonprinter en de kassalade werken alleen in de kassa-app op de laptop.">
        <Row label="Niet beschikbaar in de browser" />
      </Section>
    )
  }

  async function zoek() {
    setBezig('zoek')
    setPrinters(await lijstPrinters())
    setBezig('')
  }

  async function test(soort: 'test' | 'lade') {
    setBezig(soort)
    const r = soort === 'test' ? await printTestbon() : await openLade()
    setBezig('')
    if (r.ok) toonMelding(soort === 'test' ? 'Testbon verstuurd naar de printer.' : 'Kassalade opent.', 'succes')
    else toonMelding(`${soort === 'test' ? 'Testbon' : 'Kassalade'} mislukt: ${r.fout ?? 'onbekende fout'}`, 'fout')
  }

  const gekozenOntbreekt = bonprinter !== '' && printers !== null && !printers.some((p) => p.naam === bonprinter)

  return (
    <Section
      title="Bonprinter"
      footer="Kies de Epson (of andere ESC/POS-bonprinter) zoals hij in Windows heet. Keukenbonnen, klantbonnen en de kassalade gaan via deze printer. Alleen voor dit apparaat."
    >
      <Row label="Printer" detail={bonprinter || 'Nog niet gekozen'}>
        <Button size="sm" variant="tinted" onClick={() => void zoek()} disabled={bezig !== ''}>
          {bezig === 'zoek' ? 'Zoeken…' : 'Vernieuwen'}
        </Button>
      </Row>
      {gekozenOntbreekt && (
        <p className="px-4 py-3 t-footnote text-[var(--orange)]">
          Deze printer is nu niet gevonden in Windows. Staat hij aan en zit de USB-kabel erin?
        </p>
      )}
      {printers?.length === 0 && (
        <p className="px-4 py-3 t-footnote text-[var(--label-3)]">Geen printers gevonden. Installeer eerst de Epson-driver.</p>
      )}
      {printers?.map((p) => (
        <Row
          key={p.naam}
          label={p.label}
          detail={p.standaard ? 'Standaardprinter van Windows' : undefined}
          onClick={() => update({ bonprinter: p.naam })}
        >
          {bonprinter === p.naam && <Check size={20} className="text-[var(--accent)]" strokeWidth={2.6} />}
        </Row>
      ))}
      {bonprinter && (
        <Row label="Geen bonprinter gebruiken" onClick={() => update({ bonprinter: '' })}>
          <span className="t-subhead text-[var(--red)]">Loskoppelen</span>
        </Row>
      )}
      <Row label="Papierbreedte">
        <div className="w-44">
          <Segmented
            value={String(bonBreedte)}
            onChange={(v) => update({ bonBreedte: Number(v) as 48 | 32 })}
            options={[{ value: '48', label: '80 mm' }, { value: '32', label: '58 mm' }]}
          />
        </div>
      </Row>
      <Row label="Kassalade automatisch openen" detail="Bij contant betalen en bij splitsen">
        <Toggle on={kassaladeAuto} onChange={(v) => update({ kassaladeAuto: v })} />
      </Row>
      <div className="flex gap-2 px-4 py-3">
        <Button size="sm" variant="gray" disabled={!bonprinter || bezig !== ''} onClick={() => void test('test')}>
          <Printer size={15} /> {bezig === 'test' ? 'Printen…' : 'Testbon'}
        </Button>
        <Button size="sm" variant="gray" disabled={!bonprinter || bezig !== ''} onClick={() => void test('lade')}>
          <Inbox size={15} /> Lade openen
        </Button>
      </div>
    </Section>
  )
}

// ─── weergave ─────────────────────────────────────────────────────────────────

function WeergaveTab() {
  const { thema, update } = useInstellingenStore()
  const opties = [
    { value: 'light' as const, label: 'Licht',       icon: Sun,     voorbeeld: { bg: '#F2F2F7', kaart: '#FFFFFF', tekst: '#1D1D1F' } },
    { value: 'dark' as const,  label: 'Donker',      icon: Moon,    voorbeeld: { bg: '#000000', kaart: '#1C1C1E', tekst: '#F5F5F7' } },
    { value: 'auto' as const,  label: 'Automatisch', icon: SunMoon, voorbeeld: null },
  ]
  return (
    <div className="space-y-8">
      <Section title="Uiterlijk" footer="Automatisch: licht van 07:00 tot 20:00, daarna donker. Geldt alleen voor dit apparaat.">
        <div className="grid grid-cols-3 gap-3 p-4">
          {opties.map((o) => {
            const actief = thema === o.value
            return (
              <button key={o.value} type="button" onClick={() => update({ thema: o.value })} className="press flex flex-col items-center gap-2.5">
                <span
                  className="w-full aspect-[4/3] rounded-[14px] overflow-hidden p-2 flex gap-1.5"
                  style={{
                    background: o.voorbeeld?.bg ?? 'linear-gradient(135deg, #F2F2F7 50%, #000 50%)',
                    boxShadow: actief ? '0 0 0 2.5px var(--accent)' : 'inset 0 0 0 0.5px var(--separator)',
                  }}
                >
                  <span className="w-1/4 rounded-[6px]" style={{ background: o.voorbeeld?.kaart ?? 'rgba(255,255,255,0.7)' }} />
                  <span className="flex-1 grid grid-cols-2 gap-1">
                    {[0, 1, 2, 3].map((i) => <span key={i} className="rounded-[5px]" style={{ background: o.voorbeeld?.kaart ?? 'rgba(128,128,128,0.45)' }} />)}
                  </span>
                </span>
                <span className={`t-subhead font-medium flex items-center gap-1.5 ${actief ? 'text-[var(--accent-text)]' : 'text-[var(--label-2)]'}`}>
                  <o.icon size={15} /> {o.label}
                </span>
              </button>
            )
          })}
        </div>
      </Section>

      <Section title="Over">
        <Row label="Mercaro POS" detail={IS_KASSA ? 'Kassamodus' : 'Beheer op afstand'}>
          <span className="t-subhead text-[var(--label-3)] tabular-nums flex items-center gap-1.5"><Info size={14} /> v0.2.0</span>
        </Row>
      </Section>
    </div>
  )
}

// ─── pagina ───────────────────────────────────────────────────────────────────

export function InstellingenPage() {
  const [tab, setTab] = useState<TabId>('bedrijf')
  const huidig = useMemo(() => TABS.find((t) => t.id === tab)!, [tab])

  return (
    <div className="flex-1 overflow-y-auto scroll-thin bg-[var(--bg)]">
      <div className="max-w-[1120px] mx-auto px-4 sm:px-6 lg:px-10 pt-1 md:pt-8 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <PageHeader title="Instellingen" />

        <div className="lg:grid lg:grid-cols-[248px_1fr] lg:gap-10 items-start">
          {/* Navigatie: lijst op groot scherm, horizontale chips op telefoon */}
          <nav className="lg:sticky lg:top-0 mb-6 lg:mb-0">
            <div className="hidden lg:block card overflow-hidden p-1.5">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`w-full flex items-center gap-3 h-11 px-2.5 rounded-[10px] text-left transition-colors ${
                    tab === t.id ? 'bg-[var(--accent)] text-white' : 'text-[var(--label)] hover:bg-[var(--fill-3)]'
                  }`}
                >
                  <TabIcoon icon={t.icon} kleur={tab === t.id ? 'rgba(255,255,255,0.22)' : t.kleur} />
                  <span className="t-callout font-medium">{t.label}</span>
                </button>
              ))}
            </div>
            <div className="lg:hidden flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 sm:-mx-6 sm:px-6">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`press shrink-0 h-9 px-4 rounded-full t-subhead font-semibold ${tab === t.id ? 'bg-[var(--label)] text-[var(--surface)]' : 'bg-[var(--fill-2)] text-[var(--label)]'}`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </nav>

          <section key={tab} className="anim-rise min-w-0">
            <h2 className="t-title2 text-[var(--label)] mb-5 hidden lg:flex items-center gap-3">
              <TabIcoon icon={huidig.icon} kleur={huidig.kleur} /> {huidig.label}
            </h2>
            {tab === 'bedrijf' && <BedrijfTab />}
            {tab === 'bon' && <BonTab />}
            {tab === 'medewerkers' && <MedewerkersTab />}
            {tab === 'promoties' && <PromotiesTab />}
            {tab === 'kassa' && <KassaTab />}
            {tab === 'weergave' && <WeergaveTab />}
          </section>
        </div>
      </div>
    </div>
  )
}
