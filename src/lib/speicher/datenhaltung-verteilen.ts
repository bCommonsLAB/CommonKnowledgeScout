/**
 * @fileoverview Monatskosten nach belegtem Platz verteilen (Welle K6). Rein.
 *
 * Betrag des Monats (Belege „nach belegtem Platz") mal Anteil der Library am
 * belegten Platz ALLER Libraries im Schnappschuss desselben Monats. Gerechnet
 * wird beim Lesen, gespeichert wird nichts: Ein gespeicherter Anteil waere
 * falsch, sobald ein Beleg dazukommt oder korrigiert wird.
 *
 * Verteilt wird in ganzen Cent nach dem Verfahren der groessten Reste, in der
 * Reihenfolge der Library-Kennungen: Die Anteile ergeben GENAU den
 * Monatsbetrag, bei jedem Lesen dieselben.
 *
 * Annahme zu O7 (vom Owner zu bestaetigen): Gemeinsame und verwaiste
 * Sammlungen gehoeren keiner Library. Ihr Platz zaehlt im Nenner NICHT mit —
 * der Monatsbetrag geht ganz auf die Libraries, die damit den gemeinsamen
 * Teil anteilig mittragen („umgelegt").
 *
 * Fehlt etwas, gibt es keinen Betrag und auch keine 0: kein Beleg, kein
 * Schnappschuss, ein unvollstaendiger Schnappschuss (Sammlungen nicht lesbar —
 * eine fehlende Sammlung waere sonst still „0 Bytes"), Library nicht im
 * Schnappschuss, oder die Library belegt nichts.
 */

import { ausCent, inCent, verteileCent } from '@/lib/belege/cent-verteilen'
import type { DatenhaltungAnteil } from '@/types/admin-datenhaltung'

export interface VerteilGroessen {
  libraries: ReadonlyArray<{ libraryId: string; belegtBytes: number }>
  /** true = bei der Messung waren Sammlungen nicht lesbar; dann wird nicht verteilt. */
  unvollstaendig: boolean
}

export interface Verteilung {
  /** Summe des belegten Platzes aller Libraries; null ohne (vollstaendigen) Schnappschuss. */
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

/** `betragEur` = Monatsbetrag (null = kein Beleg); `groessen` = Schnappschuss des Monats (null = keiner). */
export function datenhaltungVerteilen(betragEur: number | null, groessen: VerteilGroessen | null): Verteilung {
  if (betragEur !== null && (!Number.isFinite(betragEur) || betragEur < 0)) throw new Error(`datenhaltungVerteilen: Monatsbetrag muss eine Zahl ≥ 0 sein (hier: "${betragEur}")`)
  if (groessen === null) return { librariesBytes: null, verteiltEur: null, anteile: new Map(), ohneZeile: ohne('kein_schnappschuss') }

  const anteile = new Map<string, DatenhaltungAnteil>()
  // Feste Reihenfolge: Sie entscheidet, wer bei gleichem Rest den Rundungs-Cent bekommt.
  const sortiert = [...groessen.libraries].sort((a, b) => (a.libraryId < b.libraryId ? -1 : a.libraryId > b.libraryId ? 1 : 0))
  for (const l of sortiert) {
    if (!Number.isFinite(l.belegtBytes) || l.belegtBytes < 0) throw new Error(`datenhaltungVerteilen: ungültige Größe für "${l.libraryId}": "${l.belegtBytes}"`)
    if (anteile.has(l.libraryId)) throw new Error(`datenhaltungVerteilen: Library "${l.libraryId}" steht doppelt im Schnappschuss`)
    anteile.set(l.libraryId, ohne('kein_beleg', l.belegtBytes))
  }
  if (groessen.unvollstaendig) {
    // Die gemessene Groesse bleibt sichtbar, aber ohne Anteil: Sie kann zu klein sein.
    for (const l of sortiert) anteile.set(l.libraryId, ohne('schnappschuss_unvollstaendig', l.belegtBytes))
    return { librariesBytes: null, verteiltEur: null, anteile, ohneZeile: ohne('schnappschuss_unvollstaendig') }
  }

  const summe = sortiert.reduce((s, l) => s + l.belegtBytes, 0)
  const mitPlatz = sortiert.filter((l) => l.belegtBytes > 0)
  const cent = betragEur !== null && mitPlatz.length > 0 ? verteileCent(inCent(betragEur), mitPlatz.map((l) => l.belegtBytes)) : null
  for (const l of sortiert) {
    // Eine Library ohne Daten hat ihren eigenen Zustand — nie „verteilt" mit 0 €.
    if (l.belegtBytes === 0) anteile.set(l.libraryId, ohne('nichts_belegt', 0))
    else if (cent === null) anteile.set(l.libraryId, ohne('kein_beleg', l.belegtBytes, l.belegtBytes / summe))
    else anteile.set(l.libraryId, { zustand: 'verteilt', betragEur: ausCent(cent[mitPlatz.indexOf(l)]), anteil: l.belegtBytes / summe, belegtBytes: l.belegtBytes, herkunft: 'verteilt' })
  }
  return {
    librariesBytes: summe,
    verteiltEur: cent === null ? null : ausCent(cent.reduce((s, x) => s + x, 0)),
    anteile,
    // Wer im Schnappschuss fehlt, kam nach der Messung dazu — das ist kein „0 Bytes".
    ohneZeile: ohne('nicht_im_schnappschuss'),
  }
}

/** Der Anteil einer Library — auch dann ein ausdruecklicher Zustand, wenn sie im Schnappschuss fehlt. */
export function anteilFuer(v: Verteilung, libraryId: string): DatenhaltungAnteil {
  return v.anteile.get(libraryId) ?? v.ohneZeile
}
