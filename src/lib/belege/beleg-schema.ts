/**
 * @fileoverview Eingabe eines Kostenbelegs pruefen (Welle K6) — EIN Schema fuer
 * die Admin-Route und das Formular. Rein, ohne Datenbank.
 *
 * Regeln des Owners, hier fest verdrahtet (nicht im Formular allein):
 * - Sprachmodelle werden NIE verteilt: nur `nur_abgleich`.
 * - Arbeit wird erfasst, aber nicht verteilt: nur `nur_intern`.
 * - Nur Euro. Eine andere Waehrung wird abgelehnt, nicht umgerechnet.
 * - Arbeit: entweder ein Betrag oder Stunden mal Stundensatz; der Betrag wird
 *   dann gerechnet und zusammen mit Stunden und Satz gespeichert.
 */

import { z } from 'zod'
import { BELEG_ARTEN, BELEG_VERTEILUNGEN, BELEG_WAEHRUNG, type BelegArt, type BelegDaten, type BelegVerteilung } from '@/types/kostenbeleg'
import { belegMonate } from './beleg-monate'

/** Fehler einer Eingabe, die der Admin beheben kann (Route: 400). */
export class BelegFehler extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BelegFehler'
  }
}

/** Welche Verteilungen eine Art zulaesst. */
export const ERLAUBTE_VERTEILUNG: Record<BelegArt, ReadonlyArray<BelegVerteilung>> = {
  datenbank: BELEG_VERTEILUNGEN,
  server: BELEG_VERTEILUNGEN,
  speicher: BELEG_VERTEILUNGEN,
  sonstiges: BELEG_VERTEILUNGEN,
  sprachmodelle: ['nur_abgleich'],
  arbeit: ['nur_intern'],
}

const betrag = (name: string) => z.number({ invalid_type_error: `${name} muss eine Zahl sein.` }).finite(`${name} muss eine Zahl sein.`).positive(`${name} muss größer als 0 sein.`)

/** Auf Cent runden. */
export function cent(wert: number): number {
  return Math.round(wert * 100) / 100
}

export const belegEingabeSchema = z
  .object({
    bezeichnung: z.string().trim().min(1, 'Bezeichnung fehlt.').max(200, 'Bezeichnung ist zu lang (höchstens 200 Zeichen).'),
    art: z.enum(BELEG_ARTEN, { errorMap: () => ({ message: `Art muss eine von ${BELEG_ARTEN.join(', ')} sein.` }) }),
    von: z.string().min(1, 'Beginn des Zeitraums fehlt.'),
    bis: z.string().min(1, 'Ende des Zeitraums fehlt.'),
    waehrung: z.string(),
    verteilung: z.enum(BELEG_VERTEILUNGEN, { errorMap: () => ({ message: `Verteilung muss eine von ${BELEG_VERTEILUNGEN.join(', ')} sein.` }) }),
    betragEur: betrag('Betrag').nullable(),
    stunden: betrag('Stunden').nullable(),
    stundensatzEur: betrag('Stundensatz').nullable(),
  })
  .strict()
  .superRefine((e, ctx) => {
    const fehler = (path: string, message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message })
    if (e.waehrung !== BELEG_WAEHRUNG) fehler('waehrung', `Währung "${e.waehrung}" wird nicht unterstützt — Belege werden vorerst nur in ${BELEG_WAEHRUNG} erfasst.`)
    // Fehlt ein Datum, ist das schon gemeldet; geprueft wird nur ein vollstaendiger Zeitraum.
    if (e.von !== '' && e.bis !== '') {
      try {
        belegMonate({ von: e.von, bis: e.bis })
      } catch (error) {
        fehler(e.von > e.bis ? 'bis' : 'von', error instanceof Error ? error.message : String(error))
      }
    }
    if (!ERLAUBTE_VERTEILUNG[e.art].includes(e.verteilung)) {
      fehler('verteilung', e.art === 'sprachmodelle'
        ? 'Rechnungen für Sprachmodelle werden nie verteilt — ihre Kosten sind schon je Frage und je Dokument gezählt. Verteilung: nur Abgleich.'
        : 'Arbeit wird erfasst, aber nicht verteilt. Verteilung: nur intern.')
    }
    const nachStunden = e.stunden !== null || e.stundensatzEur !== null
    if (nachStunden && e.art !== 'arbeit') fehler('stunden', 'Stunden und Stundensatz gibt es nur bei der Art Arbeit.')
    if (nachStunden && (e.stunden === null || e.stundensatzEur === null)) fehler(e.stunden === null ? 'stunden' : 'stundensatzEur', 'Stunden und Stundensatz gehören zusammen.')
    if (!nachStunden && e.betragEur === null) fehler('betragEur', e.art === 'arbeit' ? 'Betrag fehlt — oder Stunden und Stundensatz angeben.' : 'Betrag fehlt.')
    if (e.stunden !== null && e.stundensatzEur !== null && e.betragEur !== null && Math.abs(e.betragEur - cent(e.stunden * e.stundensatzEur)) > 0.005) {
      fehler('betragEur', 'Betrag und Stunden mal Stundensatz widersprechen sich — eines von beiden angeben.')
    }
  })

export type BelegEingabe = z.infer<typeof belegEingabeSchema>

/** Geprueft → was gespeichert wird; bei Stunden mal Satz ist der Betrag gerechnet. */
export function belegAusEingabe(roh: unknown): BelegDaten {
  const ergebnis = belegEingabeSchema.safeParse(roh)
  if (!ergebnis.success) throw new BelegFehler(ergebnis.error.issues.map((i) => i.message).join(' '))
  const e = ergebnis.data
  const nachStunden = e.stunden !== null && e.stundensatzEur !== null
  const betragEur = nachStunden ? cent((e.stunden ?? 0) * (e.stundensatzEur ?? 0)) : e.betragEur
  if (betragEur === null || betragEur <= 0) throw new BelegFehler('Betrag fehlt.')
  return {
    bezeichnung: e.bezeichnung, art: e.art, von: e.von, bis: e.bis, betragEur, waehrung: BELEG_WAEHRUNG, verteilung: e.verteilung,
    stunden: nachStunden ? e.stunden : null, stundensatzEur: nachStunden ? e.stundensatzEur : null,
  }
}
