'use client'

/**
 * Zustand des Einladungsdialogs: erst laden, wer informiert wird, dann senden.
 * Ohne geladene Liste gibt es kein Absenden. Hat sich der Kreis inzwischen
 * geaendert, zeigt der Dialog die neue Liste, statt still andere zu informieren.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { EinladenAntwort, EinladeRolle, EinladungsVorschau } from '@/types/library-einladung'
import type { PersonZeile } from './adressen'
import { AnfrageFehler, einladungsPfad, rufe } from './anfrage'

export interface EinladungsFormular {
  personen: PersonZeile[]
  rolle: EinladeRolle
  nachricht: string
  /** Zusatz nur für Mitwirkende; bei anderen Rollen geht er nicht mit. */
  feldpflege: boolean
}

/** Leere Zeilen zaehlen nicht; eine Zeile nur mit Namen schon, damit sie nicht still verschwindet. */
export const ausgefuellt = (personen: PersonZeile[]): PersonZeile[] => personen.filter((p) => p.email.trim() || p.name.trim())

export function useEinladen(libraryId: string, offen: boolean) {
  const [vorschau, setVorschau] = useState<EinladungsVorschau | null>(null)
  const [ladefehler, setLadefehler] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  const [sendet, setSendet] = useState(false)
  // Nur die juengste Abfrage zaehlt (Library gewechselt, Dialog neu geoeffnet).
  const lauf = useRef(0)

  const lade = useCallback(async () => {
    const nr = ++lauf.current
    setVorschau(null)
    setLadefehler(false)
    try {
      const neu = await rufe<EinladungsVorschau>(einladungsPfad(libraryId))
      if (nr === lauf.current) setVorschau(neu)
    } catch (error) {
      console.error('[einladen] Liste der Informierten nicht ladbar:', error)
      if (nr === lauf.current) setLadefehler(true)
    }
  }, [libraryId])

  useEffect(() => {
    if (!offen) return
    setFehler(null)
    void lade()
  }, [offen, lade])

  async function sende(formular: EinladungsFormular): Promise<EinladenAntwort | null> {
    if (!vorschau || sendet) return null
    setSendet(true)
    setFehler(null)
    try {
      return await rufe<EinladenAntwort>(einladungsPfad(libraryId), 'POST', {
        personen: ausgefuellt(formular.personen).map((p) => ({ email: p.email.trim(), ...(p.name.trim() ? { name: p.name.trim() } : {}) })),
        ...(formular.rolle === 'contributor' && formular.feldpflege ? { feldpflege: true } : {}),
        rolle: formular.rolle, stand: vorschau.stand, nachricht: formular.nachricht.trim() || undefined,
      })
    } catch (error) {
      console.error('[einladen] Einladung nicht verschickt:', error)
      if (error instanceof AnfrageFehler && error.vorschau) setVorschau(error.vorschau)
      setFehler(error instanceof Error ? error.message : String(error))
      return null
    } finally {
      setSendet(false)
    }
  }

  return { vorschau, ladefehler, fehler, sendet, lade, sende }
}
