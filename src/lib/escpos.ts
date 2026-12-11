/**
 * Minimale ESC/POS-bouwer voor thermische bonprinters (Epson TM e.a.).
 *
 * Tekst gaat als codepage PC858 (West-Europees mét €-teken). Breedte in
 * kolommen: 48 voor 80 mm-papier, 32 voor 58 mm (lettertype A).
 */

// Unicode → PC858 voor de tekens die in een Nederlandse kassa voorkomen
const PC858: Record<string, number> = {
  'Ç': 0x80, 'ü': 0x81, 'é': 0x82, 'â': 0x83, 'ä': 0x84, 'à': 0x85, 'å': 0x86, 'ç': 0x87,
  'ê': 0x88, 'ë': 0x89, 'è': 0x8a, 'ï': 0x8b, 'î': 0x8c, 'ì': 0x8d, 'Ä': 0x8e, 'Å': 0x8f,
  'É': 0x90, 'æ': 0x91, 'Æ': 0x92, 'ô': 0x93, 'ö': 0x94, 'ò': 0x95, 'û': 0x96, 'ù': 0x97,
  'ÿ': 0x98, 'Ö': 0x99, 'Ü': 0x9a, 'ø': 0x9b, '£': 0x9c, 'Ø': 0x9d, '×': 0x9e,
  'á': 0xa0, 'í': 0xa1, 'ó': 0xa2, 'ú': 0xa3, 'ñ': 0xa4, 'Ñ': 0xa5, '¿': 0xa8, '½': 0xab,
  '¼': 0xac, '¡': 0xad, '«': 0xae, '»': 0xaf, 'Á': 0xb5, 'Â': 0xb6, 'À': 0xb7,
  'Ê': 0xd2, 'Ë': 0xd3, 'È': 0xd4, '€': 0xd5, 'Í': 0xd6, 'Î': 0xd7, 'Ï': 0xd8,
  'Ó': 0xe0, 'ß': 0xe1, 'Ô': 0xe2, 'Ò': 0xe3, 'Ú': 0xe9, 'Û': 0xea, 'Ù': 0xeb,
  '°': 0xf8, '·': 0xfa,
}

// Typografische tekens die de printer niet kent → eenvoudige variant
const VERVANG: Record<string, string> = {
  ' ': ' ', ' ': ' ', ' ': ' ', '−': '-', '–': '-', '—': '-', '‘': "'", '’': "'",
  '“': '"', '”': '"', '…': '...', '•': '·',
}

export function naarPC858(tekst: string): number[] {
  const uit: number[] = []
  for (const teken of tekst) {
    const t = VERVANG[teken] ?? teken
    for (const c of t) {
      const code = c.charCodeAt(0)
      if (code >= 0x20 && code < 0x7f) { uit.push(code); continue }
      if (c === '\n') { uit.push(0x0a); continue }
      const pc = PC858[c]
      if (pc != null) { uit.push(pc); continue }
      // Onbekend accent-teken → zonder accent; anders '?'
      const kaal = c.normalize('NFD').replace(/[̀-ͯ]/g, '')
      const k = kaal.charCodeAt(0)
      uit.push(kaal.length === 1 && k >= 0x20 && k < 0x7f ? k : 0x3f)
    }
  }
  return uit
}

/** Breekt tekst af op woordgrenzen zodat elke regel ≤ breedte tekens is */
export function afbreken(tekst: string, breedte: number): string[] {
  const regels: string[] = []
  for (const alinea of tekst.split('\n')) {
    let regel = ''
    for (const woord of alinea.split(/\s+/).filter(Boolean)) {
      if (woord.length > breedte) {
        if (regel) { regels.push(regel); regel = '' }
        for (let i = 0; i < woord.length; i += breedte) {
          const stuk = woord.slice(i, i + breedte)
          if (stuk.length === breedte) regels.push(stuk)
          else regel = stuk
        }
        continue
      }
      if (!regel) regel = woord
      else if (regel.length + 1 + woord.length <= breedte) regel += ' ' + woord
      else { regels.push(regel); regel = woord }
    }
    regels.push(regel)
  }
  return regels
}

export type Uitlijning = 'links' | 'midden' | 'rechts'

export class EscPos {
  private b: number[] = []
  /** Huidige tekenbreedte (1–8), nodig om kolommen goed uit te lijnen */
  private schaal = 1

  constructor(readonly kolommen: number) {
    this.raw(0x1b, 0x40)       // ESC @   reset
    this.raw(0x1b, 0x74, 19)   // ESC t   codepage PC858 (met €)
  }

  raw(...bytes: number[]) { this.b.push(...bytes); return this }

  tekst(s: string) { this.b.push(...naarPC858(s)); return this }

  regel(s = '') { return this.tekst(s).raw(0x0a) }

  uitlijn(u: Uitlijning) { return this.raw(0x1b, 0x61, u === 'links' ? 0 : u === 'midden' ? 1 : 2) }

  vet(aan: boolean) { return this.raw(0x1b, 0x45, aan ? 1 : 0) }

  omgekeerd(aan: boolean) { return this.raw(0x1d, 0x42, aan ? 1 : 0) }

  /** Tekengrootte: breedte en hoogte als vermenigvuldiging (1–8) */
  grootte(breed: number, hoog = breed) {
    const w = Math.min(8, Math.max(1, breed)), h = Math.min(8, Math.max(1, hoog))
    this.schaal = w
    return this.raw(0x1d, 0x21, ((w - 1) << 4) | (h - 1))
  }

  /** Aantal tekens per regel bij de huidige tekenbreedte */
  get breedte() { return Math.floor(this.kolommen / this.schaal) }

  lijn(teken = '-') { return this.regel(teken.repeat(this.breedte)) }

  /** Tekst links en rechts op één regel; te lange linkertekst loopt door op volgende regels */
  tweeKolom(links: string, rechts: string) {
    // Inspringing aan het begin behouden (afbreken() gooit witruimte weg)
    const inspring = links.match(/^\s*/)?.[0] ?? ''
    const ruimte = this.breedte - rechts.length - 1 - inspring.length
    const delen = afbreken(links.trimStart(), Math.max(4, ruimte)).map((d) => inspring + d)
    delen.forEach((deel, i) => {
      if (i < delen.length - 1) this.regel(deel)
      else this.regel(deel + ' '.repeat(Math.max(1, this.breedte - deel.length - rechts.length)) + rechts)
    })
    return this
  }

  /** Tekst met woordafbreking op de huidige breedte, met optionele inspringing */
  alinea(s: string, inspring = '') {
    for (const r of afbreken(s, this.breedte - inspring.length)) this.regel(inspring + r)
    return this
  }

  witregel(n = 1) { return this.raw(0x1b, 0x64, Math.min(255, n)) }

  /** Papier doorvoeren en (gedeeltelijk) afsnijden */
  snij() { return this.raw(0x1d, 0x56, 0x41, 0x04) }

  /** Kassalade openen (pin 2, standaard voor een lade aan de bonprinter) */
  lade() { return this.raw(0x1b, 0x70, 0x00, 0x19, 0xfa) }

  /** QR-code (model 2, foutcorrectie M) */
  qr(data: string, grootte = 6) {
    const d = new TextEncoder().encode(data)
    const len = d.length + 3
    this.raw(0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00)
    this.raw(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, Math.min(16, Math.max(1, grootte)))
    this.raw(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31)
    this.raw(0x1d, 0x28, 0x6b, len & 0xff, (len >> 8) & 0xff, 0x31, 0x50, 0x30, ...d)
    this.raw(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30)
    return this
  }

  /** Zwart-wit rasterafbeelding (GS v 0) */
  afbeelding(r: Raster) {
    const x = r.bytesPerRij
    this.raw(0x1d, 0x76, 0x30, 0x00, x & 0xff, (x >> 8) & 0xff, r.hoogte & 0xff, (r.hoogte >> 8) & 0xff)
    for (let i = 0; i < r.data.length; i++) this.b.push(r.data[i]!)
    return this
  }

  bytes() { return new Uint8Array(this.b) }
}

export interface Raster { bytesPerRij: number; hoogte: number; data: Uint8Array }

/** Zet een afbeelding (data-URL) om naar een printbaar zwart-wit raster */
export async function naarRaster(bron: string, maxBreedte: number, maxHoogte = 200): Promise<Raster | null> {
  try {
    const img = new Image()
    img.src = bron
    await img.decode()
    const schaal = Math.min(1, maxBreedte / img.naturalWidth, maxHoogte / img.naturalHeight)
    const w = Math.max(8, Math.round(img.naturalWidth * schaal))
    const h = Math.max(1, Math.round(img.naturalHeight * schaal))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)
    const px = ctx.getImageData(0, 0, w, h).data
    const bytesPerRij = Math.ceil(w / 8)
    const data = new Uint8Array(bytesPerRij * h)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4
        const grijs = 0.299 * px[i]! + 0.587 * px[i + 1]! + 0.114 * px[i + 2]!
        if (grijs < 140) {
          const j = y * bytesPerRij + (x >> 3)
          data[j] = (data[j] ?? 0) | (0x80 >> (x & 7))
        }
      }
    }
    return { bytesPerRij, hoogte: h, data }
  } catch {
    return null
  }
}
