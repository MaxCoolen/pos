import { supabase } from './supabase'

/**
 * Aanroepen van de Supabase Edge Function `mollie` (supabase/functions/mollie).
 * De Mollie API-sleutel staat alleen server-side; de app stuurt alleen de
 * sessie-token van de ingelogde gebruiker mee.
 */

export interface MollieTerminalInfo {
  id: string
  description: string
  brand: string
  model: string
  status: string
}

export interface MollieBetaling {
  id: string
  status: string // open | pending | authorized | paid | failed | canceled | expired
  annuleerbaar: boolean
  testUrl: string | null
}

type Verzoek =
  | { actie: 'terminals' }
  | { actie: 'start'; bedragCents: number; terminalId: string; sleutel: string }
  | { actie: 'status'; betalingId: string }
  | { actie: 'annuleer'; betalingId: string }

export async function mollieApi<T>(verzoek: Verzoek): Promise<T> {
  if (!supabase) throw new Error('Supabase is niet geconfigureerd')
  if (!navigator.onLine) throw new Error('Geen internetverbinding')

  const { data, error } = await supabase.functions.invoke('mollie', { body: verzoek })
  if (error) {
    // FunctionsHttpError bevat de response; haal onze foutmelding eruit
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ctx = (error as any).context as Response | undefined
    const body = ctx ? await ctx.json().catch(() => null) as { fout?: string } | null : null
    throw new Error(leesbareFout(body?.fout ?? error.message, ctx?.status))
  }
  return data as T
}

/** Vertaalt technische fouten naar een melding die zegt wat je moet doen. */
function leesbareFout(fout: string, status?: number): string {
  const f = fout.toLowerCase()
  if (status === 403 || f.includes('mag geen betalingen')) {
    return 'Dit account mag niet pinnen. Zet het user-ID van dit account in het Supabase-secret POS_TOEGESTANE_GEBRUIKERS.'
  }
  if (status === 401 || f.includes('niet ingelogd')) {
    return 'Je sessie is verlopen. Log opnieuw in.'
  }
  if (f.includes('mollie_api_key')) {
    return 'De Mollie API-sleutel op de server ontbreekt of is ongeldig (Supabase-secret MOLLIE_API_KEY, begint met test_ of live_).'
  }
  if (f.includes('authentication') || f.includes('unauthorized') || f.includes('api key')) {
    return `Mollie weigert de API-sleutel. Controleer MOLLIE_API_KEY in Supabase. (${fout})`
  }
  if (f.includes('failed to send') || f.includes('fetch')) {
    return 'De betaalserver is niet bereikbaar. Controleer de internetverbinding.'
  }
  return fout
}

export const haalTerminalsOp = () =>
  mollieApi<{ terminals: MollieTerminalInfo[] }>({ actie: 'terminals' }).then((d) => d.terminals)
