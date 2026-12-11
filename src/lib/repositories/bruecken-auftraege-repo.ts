/**
 * @fileoverview Repository der Bruecken-Auftraege (Welle H6, B1).
 *
 * Fassade der Domaene `bruecken_auftraege`, Schnittstelle in
 * `bruecken-auftraege-speicher.ts`. Die Warteschlange gibt es nur an der
 * Web-Instanz, und die laeuft heute mit MongoDB. Unter PostgreSQL wirft die
 * Wahl mit Klartext, statt still woandershin zu schreiben; eine SQL-Umsetzung
 * kommt mit dem Server-Wechsel (ADR 0015, nach Stufe 3).
 *
 * Konto-Domaene, nicht je Library: Die Wahl faellt ohne Library-Angabe.
 */

import 'server-only'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import { mongoBrueckenAuftraege } from './bruecken-auftraege-mongo'
import type { BrueckenAuftraegeSpeicher } from './bruecken-auftraege-speicher'

export type { AntwortStand, AuftragZustand, BrueckenAuftrag, GeraeteHerzschlag } from './bruecken-auftraege-speicher'

function ohneSql(): BrueckenAuftraegeSpeicher {
  throw new Error(
    'Die Brücke über das Gerät (Warteschlange der Web-Instanz) gibt es nur mit MongoDB; ' +
      'unter PostgreSQL fehlt die Umsetzung noch.',
  )
}

/** Die Umsetzung dieser Instanz. */
export function brueckenAuftraege(): Promise<BrueckenAuftraegeSpeicher> {
  return waehleUmsetzung({ mongodb: mongoBrueckenAuftraege, postgres: ohneSql })
}
