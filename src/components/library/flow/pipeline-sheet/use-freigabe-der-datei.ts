"use client"

/**
 * Freigabe der Datei im Dialog „Aufbereiten & Publizieren" (E16, Welle F1).
 *
 * Laedt beim Oeffnen die Mindest-Freigabe der Library und, falls die Datei
 * schon einen Twin hat, dessen Freigabe. Ohne Twin waehlt man hier; der Wert
 * geht als `freigabe` mit dem Start mit und landet im Frontmatter des ersten
 * Twins. Mit Twin wird nichts mitgeschickt: Der Server behaelt den Wert des
 * Twins; gewechselt wird ueber einen eigenen Knopf (Welle F4,
 * `freigabe-wechsel-knopf.tsx`), danach laedt `neuLaden` den Stand.
 */

import * as React from 'react'
import {
  FREIGABE_VORGABE,
  istFreigabe,
  vorauswahlFuerNeueDatei,
  waehlbareFreigaben,
  type Freigabe,
  type FreigabeDerDatei,
  type FreigabeWahl,
} from '@/lib/freigabe/freigabe'

interface Antwort {
  mindest: Freigabe
  bestehend: FreigabeDerDatei | null
}

export type FreigabeStand =
  | { art: 'laedt' }
  | { art: 'fehler'; fehler: string }
  | { art: 'neu'; mindest: Freigabe; wahl: FreigabeWahl[] }
  | { art: 'bestehend'; bestehend: FreigabeDerDatei; mindest: Freigabe }

function istAntwort(wert: unknown): wert is Antwort {
  if (!wert || typeof wert !== 'object') return false
  const a = wert as { mindest?: unknown; bestehend?: unknown }
  if (!istFreigabe(a.mindest)) return false
  if (a.bestehend === null) return true
  const b = a.bestehend as { freigabe?: unknown; ausBestandsregel?: unknown } | undefined
  return !!b && istFreigabe(b.freigabe) && typeof b.ausBestandsregel === 'boolean'
}

export function useFreigabeDerDatei(args: { isOpen: boolean; libraryId: string; sourceId: string }) {
  const { isOpen, libraryId, sourceId } = args
  const [stand, setStand] = React.useState<FreigabeStand>({ art: 'laedt' })
  const [gewaehlt, setGewaehlt] = React.useState<Freigabe>(FREIGABE_VORGABE)
  const [ladeZaehler, setLadeZaehler] = React.useState(0)
  const neuLaden = React.useCallback(() => setLadeZaehler((n) => n + 1), [])

  React.useEffect(() => {
    if (!isOpen) return
    let abgebrochen = false
    setStand({ art: 'laedt' })
    const adresse = `/api/library/${encodeURIComponent(libraryId)}/freigabe?sourceId=${encodeURIComponent(sourceId)}`
    fetch(adresse)
      .then(async (res) => {
        const json: unknown = await res.json()
        if (!res.ok) {
          const fehler = (json as { error?: unknown }).error
          throw new Error(typeof fehler === 'string' ? fehler : `HTTP ${res.status}`)
        }
        if (!istAntwort(json)) throw new Error('Unerwartete Antwort der Freigabe-Abfrage')
        return json
      })
      .then((antwort) => {
        if (abgebrochen) return
        if (antwort.bestehend) {
          setStand({ art: 'bestehend', bestehend: antwort.bestehend, mindest: antwort.mindest })
          return
        }
        setGewaehlt(vorauswahlFuerNeueDatei(antwort.mindest))
        setStand({ art: 'neu', mindest: antwort.mindest, wahl: waehlbareFreigaben(antwort.mindest) })
      })
      .catch((err: unknown) => {
        console.error('[useFreigabeDerDatei] Freigabe nicht lesbar:', err)
        if (!abgebrochen) setStand({ art: 'fehler', fehler: err instanceof Error ? err.message : String(err) })
      })
    return () => {
      abgebrochen = true
    }
  }, [isOpen, libraryId, sourceId, ladeZaehler])

  /**
   * Fuer `onStart`: nur bei einer Datei ohne Twin die gewaehlte Freigabe.
   * Sonst nichts — der Server entscheidet nach dokumentierter Regel (Wert des
   * bestehenden Twins, sonst Mindest-Freigabe der Library).
   */
  const toStartArgs = React.useCallback(
    (): { freigabe?: Freigabe } => (stand.art === 'neu' ? { freigabe: gewaehlt } : {}),
    [stand.art, gewaehlt],
  )

  return { stand, gewaehlt, setGewaehlt, toStartArgs, neuLaden }
}
