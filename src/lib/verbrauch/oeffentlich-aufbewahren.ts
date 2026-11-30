/**
 * @fileoverview Oeffentliche Zahlen zum Aufbewahren eines Archivs (Welle K6,
 * Sicht C). Rein, ohne Datenbank.
 *
 * Hinaus geht NUR der Betrag dieser einen Library — je Feld einzeln benannt.
 * Nie: Belege und ihre Namen, Arbeit, der Monatsbetrag der Plattform, der
 * Anteil oder die Groesse (aus Betrag und Anteil liesse sich der Monatsbetrag
 * rueckrechnen), Daten anderer Libraries.
 *
 * Der Betrag ist ein Anteil an Belegen, kein Messwert: Die Seite zeigt ihn mit
 * „≈". Fehlt Beleg oder Messung, steht der Zustand da, keine 0. Das Jahr
 * zaehlt nur Monate, fuer die verteilt wurde — es wird nie von einem Monat auf
 * zwoelf hochgerechnet.
 */

import type { DatenhaltungAnteil, DatenhaltungZustand } from '@/types/admin-datenhaltung'
import type { VerbrauchKostenStatus } from './erschliessung-typen'

export const JAHR_MONATE = 12

export interface AufbewahrenAntwort {
  /** Der laufende Monat, `JJJJ-MM`. */
  monat: string
  zustand: DatenhaltungZustand
  /** Anteil dieser Library im Monat, auf Cent gerundet; nur bei `verteilt`. */
  betragEur: number | null
  jahr: {
    /** Erster und letzter der zwoelf Monate (der letzte ist der laufende). */
    von: string
    bis: string
    aufbewahren: {
      /** Monate (von zwoelf), fuer die ein Anteil verteilt wurde. */
      monateBekannt: number
      /** Summe dieser Monate, auf Cent gerundet; null, wenn keiner bekannt ist. */
      betragEur: number | null
    }
    fragen: {
      /** Kosten der Fragen in den zwoelf Monaten; null ohne Kurs oder ohne Preis. */
      kostenEur: number | null
      kostenStatus: VerbrauchKostenStatus | null
      /** true = mehr Fragen als ausgewertet; der Betrag ist eine Untergrenze. */
      abgeschnitten: boolean
    }
  }
}

const cent = (wert: number): number => Math.round(wert * 100) / 100

export interface AufbewahrenEingabe {
  /** Zwoelf Monate, aelteste zuerst, je mit dem Anteil der Library. */
  monate: ReadonlyArray<{ monat: string; anteil: DatenhaltungAnteil }>
  fragen: { kostenEur: number | null; kostenStatus: VerbrauchKostenStatus | null; abgeschnitten: boolean }
}

export function aufbewahrenOeffentlich(e: AufbewahrenEingabe): AufbewahrenAntwort {
  if (e.monate.length !== JAHR_MONATE) throw new Error(`aufbewahrenOeffentlich: erwartet ${JAHR_MONATE} Monate, bekam ${e.monate.length}`)
  const laufend = e.monate[e.monate.length - 1]
  const bekannt = e.monate.flatMap((m) => (m.anteil.zustand === 'verteilt' && m.anteil.betragEur !== null ? [m.anteil.betragEur] : []))
  if (laufend.anteil.zustand === 'verteilt' && laufend.anteil.betragEur === null) throw new Error('Zustand „verteilt" ohne Betrag')
  return {
    monat: laufend.monat,
    zustand: laufend.anteil.zustand,
    betragEur: laufend.anteil.zustand === 'verteilt' && laufend.anteil.betragEur !== null ? cent(laufend.anteil.betragEur) : null,
    jahr: {
      von: e.monate[0].monat,
      bis: laufend.monat,
      aufbewahren: { monateBekannt: bekannt.length, betragEur: bekannt.length === 0 ? null : cent(bekannt.reduce((s, x) => s + x, 0)) },
      fragen: { kostenEur: e.fragen.kostenEur, kostenStatus: e.fragen.kostenStatus, abgeschnitten: e.fragen.abgeschnitten },
    },
  }
}
