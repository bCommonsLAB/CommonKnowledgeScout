/**
 * @fileoverview Datenhaltung eines Monats laden (Welle K6): Belege des Monats,
 * Schnappschuss des Monats und die Verteilung daraus. Die Verteilung wird beim
 * Lesen gerechnet, nicht gespeichert.
 *
 * Fuer die Admin-Sicht nur hinter `pruefeKsAdmin()` aufrufen. Was hier
 * zurueckkommt, enthaelt Belege und alle Libraries — nichts davon geht
 * ungefiltert an eine oeffentliche Route.
 *
 * @module admin
 */

import { monatsTage } from '@/lib/belege/beleg-monate'
import { monatsSummen } from '@/lib/belege/beleg-summen'
import { listeBelegeImZeitraum } from '@/lib/repositories/kostenbelege-repo'
import { leseSchnappschuss } from '@/lib/repositories/speicher-schnappschuss-repo'
import { anteilFuer, datenhaltungVerteilen, type Verteilung } from '@/lib/speicher/datenhaltung-verteilen'
import { istUnvollstaendig, type Schnappschuss } from '@/lib/speicher/schnappschuss-typen'
import type { DatenhaltungLibrary, DatenhaltungMonat } from '@/types/admin-datenhaltung'
import type { BelegMonatsSummen } from '@/types/kostenbeleg'

export interface DatenhaltungGeladen {
  monat: DatenhaltungMonat
  summen: BelegMonatsSummen
  schnappschuss: Schnappschuss | null
  verteilung: Verteilung
}

/** Rein: Summen der Belege + Schnappschuss → Monat und Verteilung. */
export function datenhaltungAus(summen: BelegMonatsSummen, schnappschuss: Schnappschuss | null): DatenhaltungGeladen {
  const verteilung = datenhaltungVerteilen(summen.verteiltEur, schnappschuss ? { libraries: schnappschuss.libraries, unvollstaendig: istUnvollstaendig(schnappschuss.kopf) } : null)
  return {
    summen,
    schnappschuss,
    verteilung,
    monat: {
      monat: summen.monat,
      betragEur: summen.verteiltEur,
      belege: summen.verteiltBelege,
      schnappschuss: schnappschuss
        ? {
            genommenAm: schnappschuss.kopf.genommenAm, ausloeser: schnappschuss.kopf.ausloeser, summe: schnappschuss.kopf.summe,
            unvollstaendig: istUnvollstaendig(schnappschuss.kopf), fehler: schnappschuss.kopf.fehler, versuche: schnappschuss.kopf.versuche ?? 1,
            mehrfachBeansprucht: schnappschuss.kopf.mehrfachBeansprucht.length,
          }
        : null,
      verteiltEur: verteilung.verteiltEur,
    },
  }
}

export async function ladeDatenhaltungMonat(monat: string): Promise<DatenhaltungGeladen> {
  const tage = monatsTage(monat)
  const [belege, schnappschuss] = await Promise.all([listeBelegeImZeitraum(tage.von, tage.bis), leseSchnappschuss(monat)])
  return datenhaltungAus(monatsSummen(belege, monat), schnappschuss)
}

/** Die Datenhaltung EINER Library aus dem geladenen Monat. */
export function datenhaltungLibrary(g: DatenhaltungGeladen, libraryId: string): DatenhaltungLibrary {
  const zeile = g.schnappschuss?.libraries.find((l) => l.libraryId === libraryId) ?? null
  return {
    monat: g.monat.monat,
    anteil: anteilFuer(g.verteilung, libraryId),
    monatBetragEur: g.monat.betragEur,
    schnappschuss: zeile && g.schnappschuss
      ? {
          genommenAm: g.schnappschuss.kopf.genommenAm, dokumente: zeile.dokumente, datenBytes: zeile.datenBytes, speicherBytes: zeile.speicherBytes,
          indexBytes: zeile.indexBytes, belegtBytes: zeile.belegtBytes, sammlungen: zeile.sammlungen,
        }
      : null,
  }
}
