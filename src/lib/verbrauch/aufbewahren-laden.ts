/**
 * @fileoverview Anteil EINER Library an den Monatskosten ueber zwoelf Monate
 * laden (Welle K6) — fuer die oeffentliche Verbrauchsseite.
 *
 * Gerechnet wird je Monat DIESELBE Verteilung wie in der Admin-Sicht
 * (`datenhaltungVerteilen`, in ganzen Cent ueber alle Libraries) — sonst
 * stimmten die oeffentlichen Betraege nicht auf den Cent mit den Zeilen des
 * Admins ueberein. Dafuer werden je Monat Kennung und belegter Platz aller
 * Libraries gelesen; zurueck geht allein der Anteil der gefragten. Der
 * Aufrufer (`oeffentlich-aufbewahren.ts`) gibt davon nur den Betrag hinaus.
 */

import { monateBis, monatsTage } from '@/lib/belege/beleg-monate'
import { monatsSummen } from '@/lib/belege/beleg-summen'
import { listeBelegeImZeitraum } from '@/lib/repositories/kostenbelege-repo'
import { leseGroessen, leseSchnappschussKoepfe, type LibraryGroesse } from '@/lib/repositories/speicher-schnappschuss-repo'
import { anteilFuer, datenhaltungVerteilen } from '@/lib/speicher/datenhaltung-verteilen'
import { istUnvollstaendig, type SchnappschussKopf } from '@/lib/speicher/schnappschuss-typen'
import type { DatenhaltungAnteil } from '@/types/admin-datenhaltung'
import type { BelegDaten } from '@/types/kostenbeleg'
import { JAHR_MONATE } from './oeffentlich-aufbewahren'

export interface MonatsAnteil {
  monat: string
  anteil: DatenhaltungAnteil
}

/**
 * Rein: Belege, Koepfe (nur ganze Schnappschuesse) und die Groessen je Lauf →
 * je Monat der Anteil der Library. Jeder Monat steht fuer sich: Fehlt Beleg
 * oder Schnappschuss, wird nichts aus einem anderen Monat genommen.
 */
export function anteileJeMonat(
  libraryId: string,
  monate: ReadonlyArray<string>,
  belege: ReadonlyArray<BelegDaten>,
  koepfe: ReadonlyArray<SchnappschussKopf>,
  groessen: ReadonlyMap<string, ReadonlyArray<LibraryGroesse>>,
): MonatsAnteil[] {
  return monate.map((monat) => {
    const kopf = koepfe.find((k) => k.monat === monat) ?? null
    const verteilung = datenhaltungVerteilen(
      monatsSummen(belege, monat).verteiltEur,
      kopf ? { libraries: groessen.get(kopf.lauf) ?? [], unvollstaendig: istUnvollstaendig(kopf) } : null,
    )
    return { monat, anteil: anteilFuer(verteilung, libraryId) }
  })
}

/** Die zwoelf Monate bis einschliesslich `bisMonat`, aelteste zuerst. */
export async function ladeAufbewahrenJahr(libraryId: string, bisMonat: string): Promise<MonatsAnteil[]> {
  const monate = monateBis(bisMonat, JAHR_MONATE)
  const [belege, koepfe] = await Promise.all([
    listeBelegeImZeitraum(monatsTage(monate[0]).von, monatsTage(bisMonat).bis),
    leseSchnappschussKoepfe(monate),
  ])
  return anteileJeMonat(libraryId, monate, belege, koepfe, await leseGroessen(koepfe))
}
