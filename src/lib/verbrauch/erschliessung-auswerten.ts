/**
 * @fileoverview Verbrauch der Erschliessung je Schritt verdichten (Welle K7).
 *
 * Rein, ohne Datenbank. Grundlage der Sichten „Erstellen" (Admin) und
 * „Aufbauen" (oeffentlich): aus den gespeicherten Eintraegen je Job und
 * Schritt wird eine Zeile je Schritt und eine Gesamtsumme.
 *
 * Gezaehlt wird alles, was gemessen wurde — auch gescheiterte Aufrufe und
 * Testlaeufe: sie haben gekostet. Nichts wird geschaetzt; die Regeln fuer
 * fehlende Preise stehen in `summiereAufrufe`.
 */

import {
  VERBRAUCH_SCHRITTE, summiereAufrufe,
  type VerbrauchAufruf, type VerbrauchSchritt, type VerbrauchSumme,
} from './erschliessung-typen'

/** Was die Auswertung von einem gespeicherten Eintrag braucht. */
export interface ErschliessungEintrag {
  jobId: string
  schritt: VerbrauchSchritt
  zeit: string
  aufrufe: VerbrauchAufruf[]
}

export interface SchrittSumme extends VerbrauchSumme {
  schritt: VerbrauchSchritt
  /** Jobs, die in diesem Schritt mindestens einen Aufruf hatten. */
  jobs: number
  /** Modell-Aufrufe des Secretary, die als gescheitert gemeldet sind (haben gekostet). */
  gescheitert: number
}

export interface ErschliessungAuswertung {
  gesamt: VerbrauchSumme & { jobs: number; gescheitert: number }
  /** Nur Schritte mit Eintraegen, in der Reihenfolge von `VERBRAUCH_SCHRITTE`. */
  schritte: SchrittSumme[]
  /** Zeit des aeltesten bzw. juengsten Eintrags (ISO); null ohne Eintraege. */
  von: string | null
  bis: string | null
}

function gescheiterte(aufrufe: ReadonlyArray<VerbrauchAufruf>): number {
  return aufrufe.reduce((n, a) => n + a.zeilen.filter((z) => z.gescheitert).length, 0)
}

/** Verdichtet Eintraege (je Job und Schritt) zu einer Zeile je Schritt und einer Gesamtsumme. */
export function erschliessungAuswerten(eintraege: ReadonlyArray<ErschliessungEintrag>): ErschliessungAuswertung {
  const jeSchritt = new Map<VerbrauchSchritt, { jobs: Set<string>; aufrufe: VerbrauchAufruf[] }>()
  for (const e of eintraege) {
    const sammlung = jeSchritt.get(e.schritt) ?? { jobs: new Set<string>(), aufrufe: [] }
    sammlung.jobs.add(e.jobId)
    sammlung.aufrufe.push(...e.aufrufe)
    jeSchritt.set(e.schritt, sammlung)
  }
  const schritte: SchrittSumme[] = []
  for (const schritt of VERBRAUCH_SCHRITTE) {
    const sammlung = jeSchritt.get(schritt)
    if (!sammlung) continue
    schritte.push({ schritt, jobs: sammlung.jobs.size, gescheitert: gescheiterte(sammlung.aufrufe), ...summiereAufrufe(sammlung.aufrufe) })
  }
  const alle = eintraege.flatMap((e) => e.aufrufe)
  const zeiten = eintraege.map((e) => e.zeit).sort()
  return {
    gesamt: { ...summiereAufrufe(alle), jobs: new Set(eintraege.map((e) => e.jobId)).size, gescheitert: gescheiterte(alle) },
    schritte,
    von: zeiten[0] ?? null,
    bis: zeiten[zeiten.length - 1] ?? null,
  }
}
