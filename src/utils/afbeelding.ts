/**
 * Verkleint een gekozen afbeelding in de browser voordat hij (als base64) wordt
 * opgeslagen. Een telefoonfoto van 5 MB wordt zo een paar honderd kB, zodat
 * opslaan en synchroniseren over 4G snel en betrouwbaar blijft.
 */
export function verkleinAfbeelding(
  bestand: File,
  maxZijde: number,
  formaat: 'image/png' | 'image/jpeg' = 'image/jpeg',
  kwaliteit = 0.85,
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!bestand.type.startsWith('image/')) {
      reject(new Error('Dit is geen afbeelding.'))
      return
    }
    // SVG's zijn al klein en schalen vanzelf: ongewijzigd doorgeven
    if (bestand.type === 'image/svg+xml') {
      const r = new FileReader()
      r.onload = () => resolve(r.result as string)
      r.onerror = () => reject(new Error('Afbeelding kon niet worden gelezen.'))
      r.readAsDataURL(bestand)
      return
    }
    const url = URL.createObjectURL(bestand)
    const img = new Image()
    img.onload = () => {
      const schaal = Math.min(1, maxZijde / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.width * schaal))
      canvas.height = Math.max(1, Math.round(img.height * schaal))
      const ctx = canvas.getContext('2d')
      if (!ctx) { URL.revokeObjectURL(url); reject(new Error('Afbeelding kon niet worden verwerkt.')); return }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(url)
      resolve(canvas.toDataURL(formaat, kwaliteit))
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Afbeelding kon niet worden gelezen.')) }
    img.src = url
  })
}
