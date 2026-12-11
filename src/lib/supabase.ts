import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

const TIMEOUT_MS = 20_000

// Elke request krijgt een harde time-out: op zwak mobiel internet mag een
// hangende verbinding de kassa (of de sync-wachtrij) nooit blokkeren.
const fetchMetTimeout: typeof fetch = (input, init) =>
  fetch(input, {
    ...init,
    signal: init?.signal
      ? AbortSignal.any([init.signal, AbortSignal.timeout(TIMEOUT_MS)])
      : AbortSignal.timeout(TIMEOUT_MS),
  })

// supabase is null when env vars are not set → app runs in local-only mode
export const supabase = url && key
  ? createClient(url, key, { global: { fetch: fetchMetTimeout } })
  : null
export const supabaseIsConfigured = Boolean(url && key)
