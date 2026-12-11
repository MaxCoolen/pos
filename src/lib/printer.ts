/**
 * Bonprinter: keukenbon, klantbon, kassalade en testbon.
 *
 * Werkt alleen in de Electron-kassa met een gekozen printer. Printen mag een
 * verkoop NOOIT laten mislukken: alle functies geven { ok, fout } terug en
 * gooien geen fouten.
 */
import { EscPos, naarRaster, type Raster } from './escpos'
import { useInstellingenStore } from '../store/useInstellingenStore'
import { fmtEuro } from '../components/ui'
import type { BestelType, BonData, CartItem } from '../types'

export interface PrintResultaat { ok: boolean; fout?: string }
export interface PrinterInfo { naam: string; label: string; standaard: boolean }

interface PrinterApi {
  printers: () => Promise<PrinterInfo[]>
  printRaw: (printer: string, data: Uint8Array) => Promise<PrintResultaat>
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = () => (window as any).electronAPI as Partial<PrinterApi> | undefined

/** Kan dit apparaat printen? (Electron + een printer gekozen) */
export function kanPrinten(): boolean {
  return Boolean(api()?.printRaw) && useInstellingenStore.getState().bonprinter !== ''
}

/** Draait de app in Electron (dus is printen überhaupt mogelijk)? */
export function printenOndersteund(): boolean {
  return Boolean(api()?.printRaw)
}

export async function lijstPrinters(): Promise<PrinterInfo[]> {
  try { return (await api()?.printers?.()) ?? [] } catch { return [] }
}

async function stuur(b: EscPos): Promise<PrintResultaat> {
  const printer = useInstellingenStore.getState().bonprinter
  const printRaw = api()?.printRaw
  if (!printRaw || !printer) return { ok: false, fout: 'Geen bonprinter ingesteld' }
  try {
    return await printRaw(printer, b.bytes())
  } catch (e) {
    return { ok: false, fout: (e as Error).message }
  }
}

const kolommen = () => useInstellingenStore.getState().bonBreedte
const tijd = (iso: string) => new Date(iso).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })
const datum = (iso: string) => new Date(iso).toLocaleDateString('nl-NL', { day: '2-digit', month: '2-digit', year: 'numeric' })
const BESTEL_LABEL: Record<BestelType, string> = { afhalen: 'AFHALEN', hier: 'HIER ETEN' }

// ─── kassalade ───────────────────────────────────────────────────────────────

export function openLade(): Promise<PrintResultaat> {
  return stuur(new EscPos(kolommen()).lade())
}

// ─── keukenbon ───────────────────────────────────────────────────────────────

export interface KeukenRegel {
  aantal: number
  naam: string
  isKg: boolean
  opties: string[]
  notitie?: string
}

export interface KeukenbonData {
  bestelnummer: number
  bestelType: BestelType
  tijdstip: string
  medewerker?: string
  regels: KeukenRegel[]
  /** "OPNIEUW" bovenaan bij een herdruk, zodat de keuken niet dubbel maakt */
  herdruk?: boolean
}

/** Regels voor de keukenbon uit de winkelwagen */
export function keukenRegelsUitCart(items: CartItem[]): KeukenRegel[] {
  return items.map((i) => ({
    aantal: i.aantal,
    naam: i.product.naam,
    isKg: i.product.prijsType === 'kg',
    opties: [
      ...(i.geselecteerdeVariatie ? [i.geselecteerdeVariatie.naam] : []),
      ...(i.geselecteerdeExtras ?? []).map((e) => `+ ${e.naam}`),
    ],
    notitie: i.notitie?.trim() || undefined,
  }))
}

export function bouwKeukenbon(d: KeukenbonData): EscPos {
  const b = new EscPos(kolommen())
  b.uitlijn('midden')
  if (d.herdruk) b.vet(true).regel('*** OPNIEUW GEPRINT ***').vet(false)
  // Afhalen / hier eten: wit op zwart, groot
  b.vet(true).grootte(2).omgekeerd(true).regel(` ${BESTEL_LABEL[d.bestelType]} `).omgekeerd(false)
  b.witregel(1)
  // Bestelnummer: zo groot mogelijk
  b.grootte(5).regel(String(d.bestelnummer))
  b.grootte(1).vet(false)
  b.regel(`${tijd(d.tijdstip)}${d.medewerker ? ` · ${d.medewerker}` : ''}`)
  b.uitlijn('links').lijn('=')

  for (const r of d.regels) {
    const aantal = r.isKg ? `${Math.round(r.aantal * 1000)} g` : `${r.aantal}x`
    b.vet(true).grootte(1, 2).alinea(`${aantal} ${r.naam}`)
    b.grootte(1).vet(false)
    for (const o of r.opties) b.alinea(o, '    > ')
    if (r.notitie) b.vet(true).alinea(r.notitie, '    ! ').vet(false)
    b.regel()
  }

  b.lijn('=')
  const stuks = d.regels.reduce((s, r) => s + (r.isKg ? 1 : r.aantal), 0)
  b.uitlijn('midden').regel(`${stuks} ${stuks === 1 ? 'artikel' : 'artikelen'}`)
  b.witregel(3).snij()
  return b
}

export function printKeukenbon(d: KeukenbonData): Promise<PrintResultaat> {
  return stuur(bouwKeukenbon(d))
}

// ─── klantbon ────────────────────────────────────────────────────────────────

const METHODE: Record<string, string> = { contant: 'Contant', pin: 'Pin', cadeaubon: 'Cadeaubon', gesplitst: 'Gesplitst' }

let logoCache: { bron: string; breedte: number; raster: Raster | null } | null = null
async function logoRaster(bron: string, breedte: number) {
  if (logoCache && logoCache.bron === bron && logoCache.breedte === breedte) return logoCache.raster
  const raster = await naarRaster(bron, breedte)
  logoCache = { bron, breedte, raster }
  return raster
}

export async function bouwKlantbon(bon: BonData): Promise<EscPos> {
  const s = useInstellingenStore.getState()
  const b = new EscPos(kolommen())
  const euro = (n: number) => fmtEuro(n)

  b.uitlijn('midden')
  if (s.logo) {
    // 80 mm ≈ 576 punten breed, 58 mm ≈ 384: logo op ruim de helft daarvan
    const raster = await logoRaster(s.logo, s.bonBreedte === 48 ? 320 : 240)
    if (raster) b.afbeelding(raster).regel()
  }
  b.vet(true).grootte(1, 2).alinea(s.bedrijfsnaam).grootte(1).vet(false)
  if (s.adres) b.alinea(s.adres)
  if (s.postcode || s.plaats) b.alinea([s.postcode, s.plaats].filter(Boolean).join(' '))
  if (s.telefoon) b.regel(`Tel: ${s.telefoon}`)
  if (s.email) b.regel(s.email)
  if (s.btwNummer) b.regel(`BTW: ${s.btwNummer}`)
  if (s.kvkNummer) b.regel(`KVK: ${s.kvkNummer}`)
  if (s.bonHeader.trim()) { b.regel(); b.alinea(s.bonHeader.trim()) }

  if (bon.bestelnummer != null) {
    b.regel()
    b.vet(true).grootte(2).regel(`Bestelnr. ${bon.bestelnummer}`).grootte(1).vet(false)
    if (bon.bestelType) b.regel(bon.bestelType === 'hier' ? 'Hier eten' : 'Afhalen')
  }

  b.uitlijn('links').lijn()
  b.tweeKolom(`Datum ${datum(bon.tijdstip)}`, `Tijd ${tijd(bon.tijdstip)}`)
  b.tweeKolom('Bon', bon.transactieId.slice(0, 8).toUpperCase())
  if (bon.medewerker) b.tweeKolom('Kassier', bon.medewerker)
  b.lijn()

  for (const r of bon.regels) {
    b.alinea(r.naam)
    const isKg = !Number.isInteger(r.aantal)
    const aantal = isKg ? `${Math.round(r.aantal * 1000)} g` : `${r.aantal} x`
    b.tweeKolom(`  ${aantal} ${euro(r.prijs)}${isKg ? '/kg' : ''}`, euro(r.prijs * r.aantal))
    for (const sub of r.subRegels ?? []) b.alinea(sub.naam, '    - ')
  }

  if (bon.kortingRegels.length > 0) {
    b.lijn()
    for (const k of bon.kortingRegels) b.tweeKolom(k.naam, `-${euro(k.bedrag)}`)
  }

  b.lijn()
  if (bon.kortingRegels.length > 0) {
    b.tweeKolom('Subtotaal', euro(bon.totaalVoorKorting))
    b.tweeKolom('Korting', `-${euro(bon.totaalVoorKorting - bon.totaalNaKorting)}`)
  }
  b.tweeKolom('Waarvan btw', euro(bon.btw))
  b.lijn('=')
  b.vet(true).grootte(1, 2).tweeKolom('TOTAAL', euro(bon.totaalNaKorting)).grootte(1).vet(false)
  b.lijn('=')

  b.tweeKolom('Betaalwijze', METHODE[bon.betaalmethode] ?? bon.betaalmethode)
  if (bon.betaalmethode === 'gesplitst') {
    if (bon.contantCents != null) b.tweeKolom('  Contant', euro(bon.contantCents / 100))
    if (bon.pinCents != null) b.tweeKolom('  Pin', euro(bon.pinCents / 100))
  }
  if (bon.betaaldCents != null) b.tweeKolom('Ontvangen', euro(bon.betaaldCents / 100))
  if (bon.wisselgeldCents != null && bon.wisselgeldCents > 0) b.tweeKolom('Wisselgeld', euro(bon.wisselgeldCents / 100))

  b.regel().uitlijn('midden')
  b.alinea(s.bonFooter.trim() || 'Bedankt voor uw bezoek!')
  const qr = s.bonQrUrl.trim()
  if (qr) { b.regel(); b.qr(qr, s.bonBreedte === 48 ? 6 : 5).regel() }

  b.witregel(3).snij()
  return b
}

export async function printKlantbon(bon: BonData): Promise<PrintResultaat> {
  try {
    return await stuur(await bouwKlantbon(bon))
  } catch (e) {
    return { ok: false, fout: (e as Error).message }
  }
}

// ─── testbon ─────────────────────────────────────────────────────────────────

export function printTestbon(): Promise<PrintResultaat> {
  const b = new EscPos(kolommen())
  b.uitlijn('midden').vet(true).grootte(2).regel('Testbon').grootte(1).vet(false)
  b.regel('De bonprinter werkt.')
  b.regel(new Date().toLocaleString('nl-NL'))
  b.uitlijn('links').lijn()
  b.tweeKolom('Breedte', `${b.kolommen} tekens`)
  b.tweeKolom('Tekens', 'é ë ï ö ü € ½')
  b.tweeKolom('Bedrag', fmtEuro(1234.5))
  b.lijn()
  b.regel('1234567890'.repeat(Math.ceil(b.kolommen / 10)).slice(0, b.kolommen))
  b.witregel(3).snij()
  return stuur(b)
}
