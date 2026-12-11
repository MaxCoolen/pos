// Supabase Edge Function: veilige proxy naar de Mollie API voor terminalbetalingen.
//
// Vervangt de oude lokale Node-backend. De Mollie API-sleutel staat alleen hier
// (als Supabase secret), nooit in de app.
//
// Secrets (zet met `npx supabase secrets set NAAM=waarde`):
//   MOLLIE_API_KEY            test_... of live_...
//   POS_TOEGESTANE_GEBRUIKERS komma-gescheiden Supabase user-ID's (uuid) die mogen afrekenen.
//                             Bewust geen e-mailadressen: een ID kan niemand namaken door
//                             een account aan te maken met jouw (nog vrije) e-mailadres.
//
// Body: { actie: 'terminals' }
//       { actie: 'start',     bedragCents: number, terminalId: string, sleutel: string }
//       { actie: 'status',    betalingId: string }
//       { actie: 'annuleer',  betalingId: string }

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'

const MOLLIE = 'https://api.mollie.com/v2'
const TERMINAL_RE = /^term_[A-Za-z0-9]{1,40}$/
const BETALING_RE = /^tr_[A-Za-z0-9]{1,40}$/
const SLEUTEL_RE = /^[A-Za-z0-9-]{8,64}$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const MAX_CENTS = 999_900 // €9999,00

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function antwoord(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

async function mollie(pad: string, init: RequestInit = {}): Promise<Response> {
  const key = Deno.env.get('MOLLIE_API_KEY') ?? ''
  return await fetch(`${MOLLIE}${pad}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(15_000),
  })
}

async function mollieFout(res: Response): Promise<Response> {
  const data = await res.json().catch(() => ({})) as { detail?: string; title?: string }
  return antwoord(502, { fout: data.detail ?? data.title ?? `Mollie fout ${res.status}` })
}

// deno-lint-ignore no-explicit-any
function betalingUit(p: any) {
  return {
    id: p.id as string,
    status: p.status as string,
    annuleerbaar: Boolean(p.isCancelable),
    testUrl: (p._links?.changePaymentState?.href as string | undefined) ?? null,
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return antwoord(405, { fout: 'Alleen POST' })

  // ── Configuratie ────────────────────────────────────────────────────────────
  const mollieKey = Deno.env.get('MOLLIE_API_KEY') ?? ''
  if (!/^(test|live)_/.test(mollieKey)) {
    return antwoord(500, { fout: 'MOLLIE_API_KEY is niet ingesteld op de server' })
  }
  // Lege of ontbrekende lijst = niemand mag afrekenen (faalt dicht)
  const toegestaan = (Deno.env.get('POS_TOEGESTANE_GEBRUIKERS') ?? '')
    .split(',').map((e) => e.trim().toLowerCase()).filter((e) => UUID_RE.test(e))

  // ── Authenticatie: alleen ingelogde, toegestane gebruikers ──────────────────
  const authHeader = req.headers.get('Authorization') ?? ''
  if (!authHeader.startsWith('Bearer ')) return antwoord(401, { fout: 'Niet ingelogd' })
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: authHeader } } },
  )
  // getUser() laat de Auth-server het token controleren (niet alleen decoderen)
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.id) return antwoord(401, { fout: 'Niet ingelogd' })
  if (user.is_anonymous || !toegestaan.includes(user.id.toLowerCase())) {
    return antwoord(403, { fout: 'Dit account mag geen betalingen starten' })
  }

  // ── Actie ───────────────────────────────────────────────────────────────────
  // deno-lint-ignore no-explicit-any
  const body = await req.json().catch(() => ({})) as any

  try {
    switch (body.actie) {
      case 'terminals': {
        const res = await mollie('/terminals?limit=50')
        if (!res.ok) return await mollieFout(res)
        const data = await res.json()
        // deno-lint-ignore no-explicit-any
        const terminals = (data._embedded?.terminals ?? []).map((t: any) => ({
          id: t.id, description: t.description ?? '', brand: t.brand ?? '',
          model: t.model ?? '', status: t.status ?? '',
        }))
        return antwoord(200, { terminals })
      }

      case 'start': {
        const { bedragCents, terminalId, sleutel } = body
        if (!Number.isInteger(bedragCents) || bedragCents <= 0 || bedragCents > MAX_CENTS) {
          return antwoord(400, { fout: 'Ongeldig bedrag' })
        }
        if (typeof terminalId !== 'string' || !TERMINAL_RE.test(terminalId)) {
          return antwoord(400, { fout: 'Ongeldig terminal-ID (verwacht term_…)' })
        }
        if (typeof sleutel !== 'string' || !SLEUTEL_RE.test(sleutel)) {
          return antwoord(400, { fout: 'Ongeldige idempotency-sleutel' })
        }
        // Idempotency-Key: een herhaald verzoek (bijv. na een time-out) maakt
        // nooit een tweede betaling aan, maar geeft dezelfde terug.
        const res = await mollie('/payments', {
          method: 'POST',
          headers: { 'Idempotency-Key': sleutel },
          body: JSON.stringify({
            amount: { currency: 'EUR', value: (bedragCents / 100).toFixed(2) },
            description: 'Kassa',
            method: 'pointofsale',
            terminalId,
          }),
        })
        if (!res.ok) return await mollieFout(res)
        return antwoord(200, betalingUit(await res.json()))
      }

      case 'status': {
        if (typeof body.betalingId !== 'string' || !BETALING_RE.test(body.betalingId)) {
          return antwoord(400, { fout: 'Ongeldig betaling-ID' })
        }
        const res = await mollie(`/payments/${body.betalingId}`)
        if (!res.ok) return await mollieFout(res)
        return antwoord(200, betalingUit(await res.json()))
      }

      case 'annuleer': {
        if (typeof body.betalingId !== 'string' || !BETALING_RE.test(body.betalingId)) {
          return antwoord(400, { fout: 'Ongeldig betaling-ID' })
        }
        const res = await mollie(`/payments/${body.betalingId}`, { method: 'DELETE' })
        if (!res.ok) return await mollieFout(res)
        return antwoord(200, betalingUit(await res.json()))
      }

      default:
        return antwoord(400, { fout: 'Onbekende actie' })
    }
  } catch (err) {
    return antwoord(502, { fout: `Mollie onbereikbaar: ${(err as Error).message}` })
  }
})
