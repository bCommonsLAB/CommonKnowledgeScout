/**
 * @fileoverview Uebersetzungen beim Aufbau aus dem Ordner (ADR 0015, Stufe 2).
 *
 * @description
 * Liest `uebersetzungen.json` im Twin-Ordner und setzt sie nach dem Ingest
 * an den Index-Eintrag — ohne Sprachmodell. Die Datei ist die Wahrheit: Ihre
 * Sprachen ersetzen, was die Instanz bisher fuehrte; fehlt sie, fuehrt der
 * Eintrag keine Uebersetzungen. Was nicht passt (andere Transformation,
 * unlesbar), steht als Stand in der Zeile und wird nicht uebernommen.
 *
 * @module library/aufbau-uebersetzungen
 */

import { patchDocMetaJson } from '@/lib/repositories/doc-translation-overrides-repo'
import type { IndexOrt } from '@/lib/repositories/index-ort'
import type { StorageItem, StorageProvider } from '@/lib/storage/types'
import {
  UEBERSETZUNGEN_DATEI_NAME, UebersetzungenDateiFehler, docMetaPatchAusSprachen, leseUebersetzungenDatei,
  type SprachEintrag,
} from './uebersetzungen/format'

/** `vorhanden`/`uebernommen`: pruefend bzw. geschrieben. */
export type AufbauUebersetzungenStand = 'vorhanden' | 'uebernommen' | 'keine-datei' | 'anderer-twin' | 'unlesbar'

export type UebersetzungenImOrdner =
  | { stand: 'keine-datei' }
  | { stand: 'vorhanden'; sprachen: Record<string, SprachEintrag>; bytes: Uint8Array }
  | { stand: 'anderer-twin' | 'unlesbar'; grund: string; bytes: Uint8Array }

export interface AufbauUebersetzungenZeile {
  stand: AufbauUebersetzungenStand
  sprachen?: string[]
  grund?: string
}

/** Liest die Datei aus dem schon gelisteten Twin-Ordner; prueft, dass sie zur Transformation im Index gehoert. */
export async function uebersetzungenImOrdner(args: {
  inhalt: StorageItem[]
  provider: Pick<StorageProvider, 'getBinary'>
  twin: { vorlage: string; sprache: string }
}): Promise<UebersetzungenImOrdner> {
  const datei = args.inhalt.find((it) => it.type === 'file' && it.metadata.name === UEBERSETZUNGEN_DATEI_NAME)
  if (!datei) return { stand: 'keine-datei' }
  const bytes = new Uint8Array(await (await args.provider.getBinary(datei.id)).blob.arrayBuffer())
  try {
    const gelesen = leseUebersetzungenDatei(new TextDecoder().decode(bytes))
    if (gelesen.twin.vorlage !== args.twin.vorlage || gelesen.twin.sprache !== args.twin.sprache) {
      return {
        stand: 'anderer-twin', bytes,
        grund: `${UEBERSETZUNGEN_DATEI_NAME} gehoert zu ${gelesen.twin.vorlage}/${gelesen.twin.sprache}, im Index steht ${args.twin.vorlage}/${args.twin.sprache} — nicht uebernommen`,
      }
    }
    return { stand: 'vorhanden', sprachen: gelesen.sprachen, bytes }
  } catch (error) {
    if (!(error instanceof UebersetzungenDateiFehler)) throw error
    return { stand: 'unlesbar', grund: `${UEBERSETZUNGEN_DATEI_NAME}: ${error.message} — nicht uebernommen`, bytes }
  }
}

/** Zeile fuer das Pruef-Ergebnis. */
export function uebersetzungenZeile(imOrdner: UebersetzungenImOrdner, geschrieben: boolean): AufbauUebersetzungenZeile {
  switch (imOrdner.stand) {
    case 'keine-datei': return { stand: 'keine-datei' }
    case 'vorhanden': return { stand: geschrieben ? 'uebernommen' : 'vorhanden', sprachen: Object.keys(imOrdner.sprachen).sort() }
    case 'anderer-twin':
    case 'unlesbar': return { stand: imOrdner.stand, grund: imOrdner.grund }
  }
}

/**
 * Setzt die Uebersetzungen der Datei an den Index-Eintrag. `keine-datei`
 * entfernt, was der Eintrag fuehrte (die Datei ist die Wahrheit); bei
 * `anderer-twin` und `unlesbar` bleibt der Eintrag, wie der Ingest ihn liess.
 */
export async function setzeUebersetzungen(ort: IndexOrt, fileId: string, imOrdner: UebersetzungenImOrdner): Promise<AufbauUebersetzungenZeile> {
  if (imOrdner.stand === 'anderer-twin' || imOrdner.stand === 'unlesbar') return uebersetzungenZeile(imOrdner, false)
  const patch = docMetaPatchAusSprachen(imOrdner.stand === 'vorhanden' ? imOrdner.sprachen : {})
  if (!(await patchDocMetaJson(ort, fileId, patch))) throw new Error('Meta-Dokument fuer die Uebersetzungen nicht gefunden')
  return uebersetzungenZeile(imOrdner, true)
}
