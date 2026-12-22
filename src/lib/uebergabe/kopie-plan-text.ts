/**
 * @fileoverview Plan einer Kopie in Worten fuer die App (Welle BR7) — pur.
 *
 * Was kopiert wird und was nicht, bevor die Person bestaetigt. Ehrlich nach
 * `uebergibFamilie`: Quelle, Transkript, Transformationen und Segmente gehen
 * mit; Seitenbilder und Vektoren nicht (Owner-Entscheid 5 des Plans
 * `dateien-ueber-library-grenzen`, Embeddings je Library).
 *
 * @module uebergabe
 */
import type { TransferPlan } from '@/lib/shadow-twin/transfer-family'

export interface PlanZeile {
  art: 'mit' | 'ohne' | 'hinweis'
  text: string
}

function megabyte(bytes: number): string {
  return `${(bytes / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB`
}

export function kopiePlanAlsZeilen(plan: TransferPlan): PlanZeile[] {
  const { quelle, ziel, familie } = plan
  const zeilen: PlanZeile[] = [
    { art: 'mit', text: `Quelle „${quelle.name}“ (${megabyte(quelle.groesse)}) nach „${ziel.libraryName}“: ${ziel.pfad}` },
  ]
  if (!familie.twinDokument) {
    zeilen.push({ art: 'hinweis', text: 'Keine Aufbereitung vorhanden — es wird nur die Datei kopiert.' })
  } else {
    zeilen.push(familie.transkript
      ? { art: 'mit', text: 'Transkript (mit Segmenten, falls vorhanden)' }
      : { art: 'ohne', text: 'Kein Transkript vorhanden' })
    zeilen.push(familie.transformationen > 0
      ? { art: 'mit', text: `${familie.transformationen} Transformation${familie.transformationen === 1 ? '' : 'en'}` }
      : { art: 'ohne', text: 'Keine Transformation vorhanden' })
  }
  zeilen.push(
    { art: 'ohne', text: 'Seitenbilder: werden nicht kopiert, in der Ziel-Library bei Bedarf neu erzeugen' },
    { art: 'ohne', text: 'Suchindex (Vektoren): wird nicht kopiert — in Galerie und Suche der Ziel-Library steht die Kopie mit dem Häkchen unten oder nach „Index nachziehen“ (Owner oder Prozessbegleitung)' },
    { art: 'hinweis', text: `Das Original bleibt hier. Daneben entsteht „${plan.verweisDatei}“ mit dem Verweis auf die Kopie.` },
  )
  return zeilen
}
