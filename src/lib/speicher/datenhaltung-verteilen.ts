/**
 * @fileoverview Monatskosten nach belegtem Platz verteilen (Welle K6). Rein.
 *
 * Betrag des Monats (Belege „nach belegtem Platz") mal Anteil der Library am
 * belegten Platz ALLER Libraries im Schnappschuss desselben Monats. Gerechnet
 * wird beim Lesen, gespeichert wird nichts: Ein gespeicherter Anteil waere
 * falsch, sobald ein Beleg dazukommt oder korrigiert wird.
 *
 * Annahme zu O7 (vom Owner zu bestaetigen): Gemeinsame und verwaiste
 * Sammlungen gehoeren keiner Library. Ihr Platz zaehlt im Nenner NICHT mit —
 * der Monatsbetrag geht ganz auf die Libraries, die damit den gemeinsamen
 * Teil anteilig mittragen („umgelegt").
 *
 * Fehlt etwas, gibt es keinen Betrag und auch keine 0: kein Beleg, kein
 * Schnappschuss, Library nicht im Schnappschuss, oder niemand belegt Platz
 * (dann wird auch nicht gleichmaessig geteilt).
 */

import type { DatenhaltungAnteil } from '@/types/admin-datenhaltung'

export interface VerteilGroessen {
  libraries: ReadonlyArray<{ libraryId: string; belegtBytes: number }>
}

export interface Verteilung {
  /** Summe des belegten Platzes aller Libraries; null ohne Schnappschuss. */
  librariesBytes: number | null
  /** Was auf Libraries verteilt wurde (= Monatsbetrag); null, wenn nicht verteilt wurde. */
  verteiltEur: number | null
  /** Anteil je Library, die im Schnappschuss steht. */
  anteile: Map<string, DatenhaltungAnteil>
  /** Zustand einer Library, die NICHT in `anteile` steht. */
  ohneZeile: DatenhaltungAnteil
}

const ohne = (zustand: DatenhaltungAnteil['zustand'], belegtBytes: number | null = null, anteil: number | null = null): DatenhaltungAnteil => ({
  zustand, betragEur: null, anteil, belegtBytes, herkunft: null,
})

const rund = (wert: number): number => Math.round(wert * 1e6) / 1e6

/** `betragEur` = Monatsbetrag (null = kein Beleg); `groessen` = Schnappschuss des Monats (null = keiner). */
export function datenhaltungVerteilen(betragEur: number | null, groessen: VerteilGroessen | null): Verteilung {
  if (betragEur !== null && (!Number.isFinite(betragEur) || betragEur < 0)) throw new Error(`datenhaltungVerteilen: Monatsbetrag muss eine Zahl ≥ 0 sein (hier: "${betragEur}")`)
  if (groessen === null) return { librariesBytes: null, verteiltEur: null, anteile: new Map(), ohneZeile: ohne('kein_schnappschuss') }

  const anteile = new Map<string, DatenhaltungAnteil>()
  let summe = 0
  for (const l of groessen.libraries) {
    if (!Number.isFinite(l.belegtBytes) || l.belegtBytes < 0) throw new Error(`datenhaltungVerteilen: ungültige Größe für "${l.libraryId}": "${l.belegtBytes}"`)
    if (anteile.has(l.libraryId)) throw new Error(`datenhaltungVerteilen: Library "${l.libraryId}" steht doppelt im Schnappschuss`)
    anteile.set(l.libraryId, ohne('kein_beleg', l.belegtBytes))
    summe += l.belegtBytes
  }
  for (const [id, a] of anteile) {
    const bytes = a.belegtBytes ?? 0
    if (summe <= 0) anteile.set(id, ohne('nichts_belegt', bytes))
    else if (betragEur === null) anteile.set(id, ohne('kein_beleg', bytes, bytes / summe))
    else anteile.set(id, { zustand: 'verteilt', betragEur: rund((betragEur * bytes) / summe), anteil: bytes / summe, belegtBytes: bytes, herkunft: 'verteilt' })
  }
  return {
    librariesBytes: summe,
    verteiltEur: betragEur !== null && summe > 0 ? betragEur : null,
    anteile,
    // Wer im Schnappschuss fehlt, kam nach der Messung dazu — das ist kein „0 Bytes".
    ohneZeile: ohne('nicht_im_schnappschuss'),
  }
}

/** Der Anteil einer Library — auch dann ein ausdruecklicher Zustand, wenn sie im Schnappschuss fehlt. */
export function anteilFuer(v: Verteilung, libraryId: string): DatenhaltungAnteil {
  return v.anteile.get(libraryId) ?? v.ohneZeile
}
