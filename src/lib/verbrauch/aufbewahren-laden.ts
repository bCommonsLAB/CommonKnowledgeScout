/**
 * @fileoverview Anteil EINER Library an den Monatskosten ueber zwoelf Monate
 * laden (Welle K6) — fuer die oeffentliche Verbrauchsseite.
 *
 * Liest die Belege des Jahres, die Koepfe der Schnappschuesse und nur die
 * Zeilen dieser einen Library. Zurueck geht je Monat allein ihr Anteil; der
 * Aufrufer (`oeffentlich-aufbewahren.ts`) gibt davon nur den Betrag hinaus.
 */

import { monateBis, monatsTage } from '@/lib/belege/beleg-monate'
import { monatsSummen } from '@/lib/belege/beleg-summen'
import { listeBelegeImZeitraum } from '@/lib/repositories/kostenbelege-repo'
import { leseLibraryZeilen, leseSchnappschussKoepfe } from '@/lib/repositories/speicher-schnappschuss-repo'
import type { SchnappschussKopf, SchnappschussLibrary } from '@/lib/speicher/schnappschuss-typen'
import type { DatenhaltungAnteil } from '@/types/admin-datenhaltung'
import type { BelegDaten } from '@/types/kostenbeleg'
import { JAHR_MONATE } from './oeffentlich-aufbewahren'

export interface MonatsAnteil {
  monat: string
  anteil: DatenhaltungAnteil
}

const ohne = (zustand: DatenhaltungAnteil['zustand']): DatenhaltungAnteil => ({ zustand, betragEur: null, anteil: null, belegtBytes: null, herkunft: null })

/**
 * Rein: Anteil der Library im Monat aus dem Kopf des Schnappschusses (Summe
 * aller Libraries) und ihrer Zeile. Dieselbe Rechnung wie
 * `datenhaltungVerteilen`, ohne die Zeilen der anderen Libraries zu lesen.
 */
export function anteilImMonat(betragEur: number | null, kopf: SchnappschussKopf | null, zeile: SchnappschussLibrary | null): DatenhaltungAnteil {
  if (!kopf) return ohne('kein_schnappschuss')
  if (!zeile) return ohne('nicht_im_schnappschuss')
  const summe = kopf.summe.libraries
  if (summe <= 0) return { ...ohne('nichts_belegt'), belegtBytes: zeile.belegtBytes }
  const anteil = zeile.belegtBytes / summe
  if (betragEur === null) return { ...ohne('kein_beleg'), belegtBytes: zeile.belegtBytes, anteil }
  return { zustand: 'verteilt', betragEur: Math.round(betragEur * anteil * 1e6) / 1e6, anteil, belegtBytes: zeile.belegtBytes, herkunft: 'verteilt' }
}

/** Rein: Belege, Koepfe und Zeilen → je Monat der Anteil der Library. */
export function anteileJeMonat(monate: ReadonlyArray<string>, belege: ReadonlyArray<BelegDaten>, koepfe: ReadonlyArray<SchnappschussKopf>, zeilen: ReadonlyArray<SchnappschussLibrary>): MonatsAnteil[] {
  return monate.map((monat) => {
    const kopf = koepfe.find((k) => k.monat === monat) ?? null
    const zeile = kopf ? zeilen.find((z) => z.lauf === kopf.lauf) ?? null : null
    return { monat, anteil: anteilImMonat(monatsSummen(belege, monat).verteiltEur, kopf, zeile) }
  })
}

/** Die zwoelf Monate bis einschliesslich `bisMonat`, aelteste zuerst. */
export async function ladeAufbewahrenJahr(libraryId: string, bisMonat: string): Promise<MonatsAnteil[]> {
  const monate = monateBis(bisMonat, JAHR_MONATE)
  const [belege, koepfe] = await Promise.all([
    listeBelegeImZeitraum(monatsTage(monate[0]).von, monatsTage(bisMonat).bis),
    leseSchnappschussKoepfe(monate),
  ])
  return anteileJeMonat(monate, belege, koepfe, await leseLibraryZeilen(libraryId, koepfe))
}
