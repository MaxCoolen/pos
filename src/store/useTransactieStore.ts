import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Transactie } from '../types'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { IS_BEHEER, IS_KASSA } from '../lib/modus'

// ─── date helpers ─────────────────────────────────────────────────────────────

export function startVanDag(d: Date): Date {
  const r = new Date(d); r.setHours(0, 0, 0, 0); return r
}
export function eindVanDag(d: Date): Date {
  const r = new Date(d); r.setHours(23, 59, 59, 999); return r
}
export function startVanWeek(d: Date): Date {
  const r = new Date(d)
  const dow = r.getDay() === 0 ? 6 : r.getDay() - 1 // Mon=0
  r.setDate(r.getDate() - dow)
  r.setHours(0, 0, 0, 0)
  return r
}
export function startVanMaand(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0)
}

// ─── DB mapping ───────────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function dbToTransactie(row: any, regels: any[]): Transactie {
  return {
    id: row.id as string,
    tijdstip: row.tijdstip as string,
    regels: regels.map((r) => ({
      naam: r.naam as string,
      categorie: r.categorie as string,
      aantal: Number(r.aantal),
      prijs: Number(r.prijs),
    })),
    totaal: Number(row.totaal),
    btw: Number(row.btw),
    betaalmethode: row.betaalmethode,
    medewerker: row.employee_naam ?? undefined,
    storeId: row.store_id ?? undefined,
    employeeId: row.employee_id ?? undefined,
    betaaldCents: row.betaald_cents ?? undefined,
    wisselgeldCents: row.wisselgeld_cents ?? undefined,
    bestelnummer: row.bestelnummer ?? undefined,
    bestelType: row.bestel_type ?? undefined,
    contantCents: row.contant_cents ?? undefined,
    pinCents: row.pin_cents ?? undefined,
    isTerugboeking: row.is_terugboeking ?? false,
    origineelTransactieId: row.origineel_transactie_id ?? undefined,
    isTerugGeboekt: row.is_terug_geboekt ?? false,
  }
}

function transactieToDb(t: Transactie, storeId: string) {
  return {
    id: t.id,
    store_id: storeId,
    employee_id: t.employeeId ?? null,
    employee_naam: t.medewerker ?? null,
    totaal: t.totaal,
    btw: t.btw,
    betaalmethode: t.betaalmethode ?? 'contant',
    betaald_cents: t.betaaldCents ?? null,
    wisselgeld_cents: t.wisselgeldCents ?? null,
    bestelnummer: t.bestelnummer ?? null,
    bestel_type: t.bestelType ?? null,
    contant_cents: t.contantCents ?? null,
    pin_cents: t.pinCents ?? null,
    is_terugboeking: t.isTerugboeking ?? false,
    origineel_transactie_id: t.origineelTransactieId ?? null,
    is_terug_geboekt: t.isTerugGeboekt ?? false,
    tijdstip: t.tijdstip,
  }
}

// ─── Outbox ───────────────────────────────────────────────────────────────────
//
// Elke verkoop wordt EERST (synchroon) in localStorage gezet en pas daarna naar
// Supabase gestuurd. Pas als kop én regels bevestigd zijn verdwijnt hij uit de
// outbox. Alle schrijfacties zijn idempotent (vaste id's + ON CONFLICT DO
// NOTHING), dus opnieuw proberen geeft nooit dubbele boekingen.

const OUTBOX_KEY = 'pos-pending-sync'
const SYNC_INTERVAL_MS = 30_000
const LOKAAL_BEWAREN_DAGEN = 35
const LOKAAL_MAX_AANTAL = 4000

type OutboxItem =
  | { soort: 'transactie'; t: Transactie; storeId: string; regelIds: string[] }
  | { soort: 'teruggeboekt'; id: string }

function leesOutbox(): OutboxItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? '[]') as unknown[]
    let omgezet = false
    // Oud formaat (kale Transactie-objecten) omzetten
    const items = raw.map((x): OutboxItem => {
      const item = x as OutboxItem & Partial<Transactie>
      if ('soort' in item && item.soort) return item
      omgezet = true
      const t = x as Transactie
      return { soort: 'transactie', t, storeId: t.storeId ?? '', regelIds: t.regels.map(() => crypto.randomUUID()) }
    })
    // Direct terugschrijven zodat de regel-id's vast liggen (idempotent opnieuw proberen)
    if (omgezet) schrijfOutbox(items)
    return items
  } catch {
    return []
  }
}

function schrijfOutbox(items: OutboxItem[]) {
  const json = JSON.stringify(items)
  try {
    localStorage.setItem(OUTBOX_KEY, json)
  } catch {
    // Opslag vol: de lokale transactie-historie is een kopie (staat ook in
    // Supabase of in deze outbox) — die opofferen zodat de outbox altijd past.
    localStorage.removeItem('pos-transacties')
    localStorage.setItem(OUTBOX_KEY, json)
  }
}

async function verstuur(item: OutboxItem): Promise<string | null> {
  if (!supabase) return 'Supabase niet geconfigureerd'

  if (item.soort === 'teruggeboekt') {
    const { error } = await supabase.from('transactions').update({ is_terug_geboekt: true }).eq('id', item.id)
    return error ? error.message : null
  }

  const { t, storeId, regelIds } = item
  if (!storeId) return 'Geen vestiging bekend'

  let kop = transactieToDb(t, storeId)
  let { error } = await supabase.from('transactions').upsert(kop, { onConflict: 'id', ignoreDuplicates: true })
  // Medewerker bestaat niet (meer) in de database → boek zonder koppeling i.p.v. eeuwig vast te lopen
  if (error && (error.code === '23503' || error.code === '22P02') && kop.employee_id) {
    kop = { ...kop, employee_id: null }
    ;({ error } = await supabase.from('transactions').upsert(kop, { onConflict: 'id', ignoreDuplicates: true }))
  }
  if (error) return error.message

  // Bestond de kop al (eerdere poging), dan heeft ON CONFLICT DO NOTHING de vlag niet gezet
  if (t.isTerugGeboekt) {
    const { error: vlagFout } = await supabase.from('transactions').update({ is_terug_geboekt: true }).eq('id', t.id)
    if (vlagFout) return vlagFout.message
  }

  if (t.regels.length > 0) {
    const { error: regelFout } = await supabase.from('transaction_lines').upsert(
      t.regels.map((r, i) => ({
        id: regelIds[i],
        transaction_id: t.id,
        naam: r.naam,
        categorie: r.categorie,
        aantal: r.aantal,
        prijs: r.prijs,
      })),
      { onConflict: 'id', ignoreDuplicates: true },
    )
    if (regelFout) return regelFout.message
  }
  return null
}

let syncBezig = false
let syncGestart = false
let liveKanaal: RealtimeChannel | null = null

// ─── store ────────────────────────────────────────────────────────────────────

interface TransactieStore {
  transacties: Transactie[]
  pendingSyncCount: number
  laatsteSyncFout: string | null
  /** Bezig met ophalen uit Supabase */
  laden: boolean
  /** Laatste ophaalpoging mislukt (bijv. geen internet) */
  laadFout: boolean
  voegTransactieToe: (t: Transactie) => void
  terugboekenTransactie: (id: string) => void
  filterTransacties: (van: Date, tot: Date) => Transactie[]
  flushPendingQueue: () => Promise<void>
  initialiseer: (storeId: string) => Promise<void>
  /** Haalt een periode op uit Supabase (gepagineerd) en voegt die samen met wat er lokaal is */
  laadPeriode: (storeId: string, van: Date, tot: Date) => Promise<boolean>
}

export const useTransactieStore = create<TransactieStore>()(
  persist(
    (set, get) => ({
      transacties: [],
      pendingSyncCount: leesOutbox().length,
      laatsteSyncFout: null,
      laden: false,
      laadFout: false,

      voegTransactieToe: (transactie) => {
        set((state) => ({ transacties: [transactie, ...state.transacties] }))

        if (!supabase || !transactie.storeId) return
        const outbox = leesOutbox()
        if (!outbox.some((o) => o.soort === 'transactie' && o.t.id === transactie.id)) {
          outbox.push({
            soort: 'transactie',
            t: transactie,
            storeId: transactie.storeId,
            regelIds: transactie.regels.map(() => crypto.randomUUID()),
          })
          schrijfOutbox(outbox)
        }
        set({ pendingSyncCount: outbox.length })
        void get().flushPendingQueue()
      },

      terugboekenTransactie: (id) => {
        const origineel = get().transacties.find((t) => t.id === id)
        if (!origineel || origineel.isTerugGeboekt || origineel.isTerugboeking) return

        const terugboeking: Transactie = {
          id: crypto.randomUUID(),
          tijdstip: new Date().toISOString(),
          regels: origineel.regels.map((r) => ({ ...r, prijs: -r.prijs })),
          totaal: -origineel.totaal,
          btw: -origineel.btw,
          betaalmethode: origineel.betaalmethode,
          contantCents: origineel.contantCents != null ? -origineel.contantCents : undefined,
          pinCents: origineel.pinCents != null ? -origineel.pinCents : undefined,
          storeId: origineel.storeId,
          employeeId: origineel.employeeId,
          medewerker: origineel.medewerker,
          isTerugboeking: true,
          origineelTransactieId: id,
        }

        set((state) => ({
          transacties: state.transacties.map((t) => (t.id === id ? { ...t, isTerugGeboekt: true } : t)),
        }))

        if (supabase && origineel.storeId) {
          const outbox = leesOutbox()
          const wachtend = outbox.find((o) => o.soort === 'transactie' && o.t.id === id)
          if (wachtend && wachtend.soort === 'transactie') {
            // Origineel nog niet verstuurd: vlag gaat mee in de kop
            wachtend.t = { ...wachtend.t, isTerugGeboekt: true }
          } else {
            outbox.push({ soort: 'teruggeboekt', id })
          }
          schrijfOutbox(outbox)
        }

        get().voegTransactieToe(terugboeking)
      },

      flushPendingQueue: async () => {
        if (!supabase || syncBezig || !navigator.onLine) return
        syncBezig = true
        try {
          const items = leesOutbox()
          let fout: string | null = null
          const verstuurd = new Set<OutboxItem>()
          for (const item of items) {
            const f = await verstuur(item).catch((e: Error) => e.message)
            if (f) { fout = f; console.warn('[Sync] blijft in outbox:', f); continue }
            verstuurd.add(item)
          }
          // Opnieuw lezen: tijdens het versturen kunnen nieuwe verkopen zijn toegevoegd
          const huidig = leesOutbox()
          const isVerstuurd = (o: OutboxItem) =>
            [...verstuurd].some((v) =>
              v.soort === o.soort &&
              (v.soort === 'transactie'
                ? o.soort === 'transactie' && v.t.id === o.t.id && v.t.isTerugGeboekt === o.t.isTerugGeboekt
                : o.soort === 'teruggeboekt' && v.id === o.id))
          const rest = huidig.filter((o) => !isVerstuurd(o))
          schrijfOutbox(rest)
          set({ pendingSyncCount: rest.length, laatsteSyncFout: rest.length ? fout : null })
        } finally {
          syncBezig = false
        }
      },

      filterTransacties: (van: Date, tot: Date) => {
        const start = startVanDag(van).getTime()
        const eind = eindVanDag(tot).getTime()
        return get().transacties.filter((t) => {
          const ts = new Date(t.tijdstip).getTime()
          return ts >= start && ts <= eind
        })
      },

      initialiseer: async (storeId: string) => {
        if (!supabase) return

        if (IS_KASSA) {
          if (!syncGestart) {
            syncGestart = true
            window.addEventListener('online', () => { void get().flushPendingQueue() })
            setInterval(() => { void get().flushPendingQueue() }, SYNC_INTERVAL_MS)
          }
          await get().flushPendingQueue()
        }

        // Laatste 30 dagen ophalen (na herinstallatie / voor beheer op afstand)
        const vanDatum = new Date()
        vanDatum.setDate(vanDatum.getDate() - 30)
        await get().laadPeriode(storeId, vanDatum, new Date())

        // Beheer op afstand: live meekijken. Kort wachten na een melding zodat
        // ook de regels (die direct na de kop worden geschreven) binnen zijn.
        if (IS_BEHEER && !liveKanaal) {
          let timer: ReturnType<typeof setTimeout> | null = null
          const ververs = () => {
            if (timer) clearTimeout(timer)
            timer = setTimeout(() => {
              const gisteren = new Date(); gisteren.setDate(gisteren.getDate() - 1)
              void get().laadPeriode(storeId, startVanDag(gisteren), new Date())
            }, 2500)
          }
          liveKanaal = supabase
            .channel(`live-transacties-${storeId}`)
            .on('postgres_changes',
              { event: '*', schema: 'public', table: 'transactions', filter: `store_id=eq.${storeId}` },
              ververs)
            .subscribe()
        }
      },

      laadPeriode: async (storeId, van, tot) => {
        if (!supabase) return false
        set({ laden: true })
        const PAGINA = 1000 // Supabase geeft max. 1000 rijen per verzoek
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const rijen: any[] = []
        try {
          for (let vanaf = 0; ; vanaf += PAGINA) {
            const { data, error } = await supabase
              .from('transactions')
              .select('*, transaction_lines(*)')
              .eq('store_id', storeId)
              .gte('tijdstip', van.toISOString())
              .lte('tijdstip', tot.toISOString())
              .order('tijdstip', { ascending: false })
              .range(vanaf, vanaf + PAGINA - 1)
            if (error || !data) { set({ laden: false, laadFout: true }); return false }
            rijen.push(...data)
            if (data.length < PAGINA) break
          }
        } catch {
          set({ laden: false, laadFout: true })
          return false
        }

        set((state) => {
          const perId = new Map(state.transacties.map((t) => [t.id, t]))
          for (const row of rijen) {
            const remote = dbToTransactie(row, row.transaction_lines ?? [])
            const lokaal = perId.get(remote.id)
            perId.set(remote.id, IS_KASSA && lokaal
              // Op de kassa is de lokale versie leidend (bevat sub-regels voor de bon)
              ? { ...lokaal, isTerugGeboekt: lokaal.isTerugGeboekt || remote.isTerugGeboekt }
              : remote)
          }
          return {
            laden: false,
            laadFout: false,
            transacties: [...perId.values()].sort((a, b) => b.tijdstip.localeCompare(a.tijdstip)),
          }
        })
        return true
      },
    }),
    {
      name: 'pos-transacties',
      version: 1,
      partialize: (state) => {
        const grens = Date.now() - LOKAAL_BEWAREN_DAGEN * 24 * 60 * 60 * 1000
        return {
          transacties: state.transacties
            .filter((t) => new Date(t.tijdstip).getTime() >= grens)
            .slice(0, LOKAAL_MAX_AANTAL),
        }
      },
      // Lokale historie is een kopie: als de opslag vol is, liever die overslaan dan de app laten crashen
      storage: {
        getItem: (name) => {
          const raw = localStorage.getItem(name)
          return raw ? JSON.parse(raw) : null
        },
        setItem: (name, value) => {
          try { localStorage.setItem(name, JSON.stringify(value)) } catch (e) {
            console.warn('[Transacties] lokale historie niet opgeslagen (opslag vol?)', e)
          }
        },
        removeItem: (name) => localStorage.removeItem(name),
      },
    },
  ),
)
