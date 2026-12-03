/**
 * @fileoverview Monat aus der Adresse einer Admin-Route: `?month=JJJJ-MM`,
 * ohne Angabe der laufende Monat. Eine falsche Form ist ein Fehler (400).
 *
 * @module admin
 */

import { aktuellerMonat } from '@/lib/verbrauch/rechnen'

const MONAT = /^\d{4}-(0[1-9]|1[0-2])$/

export type MonatAngabe = { ok: true; monat: string } | { ok: false; error: string }

export function monatAusAnfrage(request: Request): MonatAngabe {
  const angabe = new URL(request.url).searchParams.get('month')
  const monat = angabe === null || angabe === '' ? aktuellerMonat() : angabe
  if (!MONAT.test(monat)) return { ok: false, error: `month muss die Form JJJJ-MM haben (hier: "${monat}")` }
  return { ok: true, monat }
}
