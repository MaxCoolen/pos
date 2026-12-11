import { supabase } from './supabase'
import { toonMelding } from '../store/useMeldingStore'

/**
 * Eén veilige manier om beheer-data (producten, categorieën, kortingen,
 * medewerkers, promoties) te wijzigen.
 *
 * Regel: Supabase is de enige bron van waarheid voor beheer-data. Een wijziging
 * gaat EERST naar Supabase; pas als die bevestigd is, past de app de lokale
 * kopie aan. Zo kan een kassa zonder internet nooit "denken" dat iets is
 * opgeslagen terwijl dat niet zo is. Verkopen werkt altijd, los hiervan.
 *
 * Geeft de data terug bij succes, of `null` bij een fout (melding is al getoond).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Rij = any

export async function schrijf(
  omschrijving: string,
  actie: () => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<Rij | null> {
  if (!supabase) return null
  if (!navigator.onLine) {
    toonMelding(`Geen internet — ${omschrijving} kan alleen online. Verkopen werkt gewoon door.`, 'fout')
    return null
  }
  try {
    const { data, error } = await actie()
    if (error) {
      toonMelding(`${omschrijving} is niet gelukt: ${leesbaar(error.message)}`, 'fout')
      return null
    }
    // Bij update/delete zonder .select() is data null maar is het wel gelukt
    return data ?? true
  } catch (e) {
    toonMelding(`${omschrijving} is niet gelukt: ${leesbaar((e as Error).message ?? String(e))}`, 'fout')
    return null
  }
}

function leesbaar(bericht: string): string {
  if (/fetch|network|abort|timeout|timed out/i.test(bericht)) return 'geen verbinding met de server. Probeer het zo opnieuw.'
  return bericht
}
