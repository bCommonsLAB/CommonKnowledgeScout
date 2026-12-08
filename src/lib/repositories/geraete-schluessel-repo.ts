/**
 * @fileoverview Repository der Geraete-Schluessel (Welle O4, H1).
 *
 * Fassade der Domaene `geraete_schluessel`: MongoDB oder PostgreSQL/PGlite nach
 * `KS_DB_MODE`, Schnittstelle in `geraete-schluessel-speicher.ts`. Die Regeln
 * (Format, Pruefwort, Gueltigkeit, Obergrenze) liegen in
 * `src/lib/geraete/geraete-schluessel-service.ts`; hier nur Lesen und Schreiben.
 *
 * Konto-Domaene, nicht je Library: Die Wahl faellt ohne Library-Angabe.
 */

import 'server-only'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import { mongoGeraeteSchluessel } from './geraete-schluessel-mongo'
import type { GeraeteSchluesselSpeicher } from './geraete-schluessel-speicher'
import { sqlGeraeteSchluessel } from './geraete-schluessel-sql'

export type { GeraeteAnfrage, GeraeteInhaber, VerbundenesGeraet } from './geraete-schluessel-speicher'

/** Die Umsetzung dieser Instanz. */
export function geraeteSchluessel(): Promise<GeraeteSchluesselSpeicher> {
  return waehleUmsetzung({ mongodb: mongoGeraeteSchluessel, postgres: sqlGeraeteSchluessel })
}
