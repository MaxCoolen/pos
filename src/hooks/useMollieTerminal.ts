/**
 * useMollieTerminal — pinbetaling via de Mollie-terminal.
 *
 *   idle → terminals_laden → terminal_kiezen → betaling_starten → wachten → geslaagd | mislukt
 *                                                                        ↘ annuleren → (geannuleerd | wachten)
 *
 * Waterdicht-regels:
 *  - Een betaling wordt aangemaakt met een idempotency-sleutel: een herhaald
 *    verzoek kan nooit een tweede betaling op de terminal zetten.
 *  - Annuleren annuleert de betaling óók op de terminal. Lukt dat niet (al
 *    betaald / geen verbinding), dan blijven we de status volgen: zo kan een
 *    betaalde klant nooit "kwijtraken".
 *  - Netwerkfouten tijdens het wachten stoppen het volgen niet.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { getKassaTerminalId } from '../utils/kassaInstellingen'
import { haalTerminalsOp, mollieApi, type MollieBetaling, type MollieTerminalInfo } from '../lib/mollie'

export type { MollieTerminalInfo }

const POLL_INTERVAL = 2000

export type MollieTerminalStatus =
  | 'idle'
  | 'terminals_laden'
  | 'terminal_kiezen'
  | 'betaling_starten'
  | 'wachten'
  | 'annuleren'
  | 'geslaagd'
  | 'mislukt'
  | 'fout'

const OK = new Set(['paid', 'authorized'])
const MISLUKT: Record<string, string> = {
  failed: 'Betaling geweigerd door kaart of terminal',
  canceled: 'Betaling geannuleerd',
  expired: 'Betaling verlopen — probeer opnieuw',
}

export function useMollieTerminal() {
  const geslagenTerminalId = getKassaTerminalId()

  const [status, setStatus] = useState<MollieTerminalStatus>('idle')
  const [foutmelding, setFoutmelding] = useState<string | null>(null)
  const [terminals, setTerminals] = useState<MollieTerminalInfo[]>([])
  const [betalingId, setBetalingId] = useState<string | null>(null)
  const [testUrl, setTestUrl] = useState<string | null>(null)
  const [verbindingWeg, setVerbindingWeg] = useState(false)

  const betalingRef = useRef<string | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const actiefRef = useRef(true)
  // Eén sleutel per poging. Alleen een nieuwe poging (opnieuw) krijgt een nieuwe.
  const sleutelRef = useRef<string>(crypto.randomUUID())

  const stopPolling = () => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = null
  }

  useEffect(() => {
    actiefRef.current = true
    return () => { actiefRef.current = false; stopPolling() }
  }, [])

  const verwerk = useCallback((b: MollieBetaling): boolean => {
    setTestUrl(b.testUrl)
    if (OK.has(b.status)) { stopPolling(); setStatus('geslaagd'); return true }
    if (b.status in MISLUKT) {
      stopPolling(); setStatus('mislukt'); setFoutmelding(MISLUKT[b.status]!)
      return true
    }
    return false
  }, [])

  const poll = useCallback(() => {
    stopPolling()
    timerRef.current = setTimeout(async () => {
      const id = betalingRef.current
      if (!id || !actiefRef.current) return
      try {
        const b = await mollieApi<MollieBetaling>({ actie: 'status', betalingId: id })
        setVerbindingWeg(false)
        if (!actiefRef.current || betalingRef.current !== id) return
        if (verwerk(b)) return
      } catch {
        setVerbindingWeg(true) // blijf gewoon volgen
      }
      if (actiefRef.current && betalingRef.current === id) poll()
    }, POLL_INTERVAL)
  }, [verwerk])

  const laadTerminals = useCallback(async () => {
    setStatus('terminals_laden'); setFoutmelding(null)
    try {
      const lijst = await haalTerminalsOp()
      if (!actiefRef.current) return
      setTerminals(lijst)
      setStatus('terminal_kiezen')
    } catch (err) {
      if (!actiefRef.current) return
      setStatus('fout'); setFoutmelding((err as Error).message)
    }
  }, [])

  const startBetaling = useCallback(async (bedragCents: number, terminalId: string) => {
    if (betalingRef.current) return // er loopt al een betaling
    setStatus('betaling_starten'); setFoutmelding(null)
    try {
      const b = await mollieApi<MollieBetaling>({
        actie: 'start', bedragCents, terminalId, sleutel: sleutelRef.current,
      })
      if (!actiefRef.current) return
      betalingRef.current = b.id
      setBetalingId(b.id)
      setStatus('wachten')
      if (!verwerk(b)) poll()
    } catch (err) {
      if (!actiefRef.current) return
      // Onzeker of Mollie de betaling heeft aangemaakt: dezelfde sleutel blijft
      // staan, dus "Opnieuw" geeft in dat geval dezelfde betaling terug.
      setStatus('fout'); setFoutmelding((err as Error).message)
    }
  }, [poll, verwerk])

  /** Annuleert op de terminal. Geeft true terug als de flow veilig gestopt is. */
  const annuleer = useCallback(async (): Promise<boolean> => {
    const id = betalingRef.current
    if (!id) return true
    stopPolling()
    setStatus('annuleren')
    try {
      const b = await mollieApi<MollieBetaling>({ actie: 'annuleer', betalingId: id })
      if (verwerk(b)) {
        // canceled → veilig gestopt; paid → klant heeft toch betaald (geslaagd)
        return b.status === 'canceled'
      }
    } catch (err) {
      setFoutmelding(`Annuleren mislukt: ${(err as Error).message}. Status wordt gevolgd.`)
    }
    // Niet bevestigd geannuleerd: blijf volgen zodat een betaling niet verloren gaat
    setStatus('wachten')
    poll()
    return false
  }, [poll, verwerk])

  /** Nieuwe poging na een mislukte of foutieve betaling. */
  const opnieuw = useCallback(() => {
    stopPolling()
    // Alleen een nieuwe sleutel als er een afgeronde (mislukte) betaling was;
    // na een technische fout houden we dezelfde sleutel (idempotent opnieuw).
    if (betalingRef.current) sleutelRef.current = crypto.randomUUID()
    betalingRef.current = null
    setBetalingId(null); setFoutmelding(null); setTestUrl(null)
    setStatus('idle')
  }, [])

  return {
    status, foutmelding, terminals, betalingId, testUrl, verbindingWeg,
    geslagenTerminalId,
    laadTerminals, startBetaling, annuleer, opnieuw,
  }
}
