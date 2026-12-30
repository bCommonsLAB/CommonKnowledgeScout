'use client'

/**
 * Laden und Speichern der pflegbaren Felder eines Eintrags
 * (`/api/library/[libraryId]/feldpflege`). Gesendet wird nur, was geändert ist,
 * zusammen mit dem Wert, den die Person gesehen hat: Hat inzwischen jemand
 * anderes gespeichert, meldet der Server einen Konflikt.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { FeldpflegeCode } from '@/lib/feldpflege/fehler'
import type { PflegeFeldStand } from '@/lib/feldpflege/speichern'

export interface PflegeMeldung {
  /** Klartext vom Server; leer bei Netzfehlern. */
  text: string
  code: FeldpflegeCode | null
}

type Antwort<T> = { ok: true; daten: T } | { ok: false; meldung: PflegeMeldung }

async function rufe<T>(url: string, init?: RequestInit): Promise<Antwort<T>> {
  try {
    const antwort = await fetch(url, { cache: 'no-store', ...init })
    const daten = (await antwort.json()) as T & { error?: string; code?: FeldpflegeCode }
    if (antwort.ok) return { ok: true, daten }
    return { ok: false, meldung: { text: daten.error ?? '', code: daten.code ?? null } }
  } catch (error) {
    console.error('[feldpflege] Anfrage fehlgeschlagen:', error)
    return { ok: false, meldung: { text: '', code: null } }
  }
}

export function useFeldpflege(libraryId: string, fileId: string) {
  const adresse = `/api/library/${encodeURIComponent(libraryId)}/feldpflege`
  const [felder, setFelder] = useState<PflegeFeldStand[] | null>(null)
  const [entwurf, setEntwurf] = useState<Record<string, string>>({})
  const [meldung, setMeldung] = useState<PflegeMeldung | null>(null)
  const [speichert, setSpeichert] = useState(false)
  /** Nur die jüngste Anfrage zählt, sonst landet der Stand eines anderen Eintrags im Formular. */
  const lauf = useRef(0)

  const lade = useCallback(async () => {
    const nr = ++lauf.current
    setFelder(null)
    setMeldung(null)
    const ergebnis = await rufe<{ felder: PflegeFeldStand[] }>(`${adresse}?fileId=${encodeURIComponent(fileId)}`)
    if (nr !== lauf.current) return
    if (!ergebnis.ok) { setMeldung(ergebnis.meldung); return }
    setFelder(ergebnis.daten.felder)
    setEntwurf(Object.fromEntries(ergebnis.daten.felder.map((f) => [f.key, f.wert])))
  }, [adresse, fileId])

  useEffect(() => {
    void lade()
    return () => { lauf.current++ }
  }, [lade])

  const geaendert = (felder ?? []).filter((f) => f.aenderbar && (entwurf[f.key] ?? f.wert).trim() !== f.wert.trim())

  /** `true`, wenn alles gespeichert ist. Bei einem Fehler bleibt die Eingabe stehen. */
  async function speichere(): Promise<boolean> {
    setSpeichert(true)
    setMeldung(null)
    const ergebnis = await rufe<object>(adresse, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileId, felder: Object.fromEntries(geaendert.map((f) => [f.key, { bisher: f.wert, neu: entwurf[f.key] }])) }),
    })
    setSpeichert(false)
    if (!ergebnis.ok) setMeldung(ergebnis.meldung)
    return ergebnis.ok
  }

  return {
    felder, entwurf, geaendert, meldung, speichert, lade, speichere,
    setze: (key: string, wert: string) => setEntwurf((e) => ({ ...e, [key]: wert })),
  }
}
