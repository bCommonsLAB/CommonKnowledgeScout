/**
 * @fileoverview Uebersetzungen je Dokument als Datei im Twin-Ordner (ADR 0015, Stufe 2).
 *
 * @description
 * Gleicht die Uebersetzungen am Index-Eintrag (`docMetaJson.translations*`)
 * mit der Datei `uebersetzungen.json` im Twin-Ordner ab — pruefend oder
 * schreibend, derselbe Weg. Geschrieben wird aus der Datenbank, ohne
 * Sprachmodell. Zugriff auf den Ordner nur ueber das `StorageProvider`-Interface.
 *
 * Kein Schritt loescht: Fuehrt die Datenbank keine Uebersetzungen, die Datei
 * aber schon, bleibt die Datei liegen und die Zeile sagt es (`nur-datei`).
 *
 * @module library/uebersetzungen-bestand
 */

import { getShadowTwinsBySourceIds, type ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import { ladeIndexUebersetzungen, listeIndexDokumente, type IndexDokument } from '@/lib/repositories/index-dokumente-repo'
import { getVectorCollectionName } from '@/lib/repositories/vector-repo'
import { twinBestandExportOffen } from '@/lib/shadow-twin/shadow-twin-config'
import { findShadowTwinFolder } from '@/lib/storage/shadow-twin'
import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'
import { waehleIndexTwin } from './index-twin'
import {
  UEBERSETZUNGEN_DATEI_NAME, UEBERSETZUNGEN_FORMAT, UEBERSETZUNGEN_VERSION, UebersetzungenDateiFehler,
  leseUebersetzungenDatei, serialisiereUebersetzungenDatei, sprachenAusDocMeta, uebersetzungenGleich,
  type UebersetzungenDatei,
} from './uebersetzungen/format'

/**
 * `keine`: weder Datenbank noch Datei fuehren Uebersetzungen.
 * `nur-datei`: die Datei fuehrt welche, die Datenbank nicht — wird nicht geloescht.
 */
export type UebersetzungenStand = 'aktuell' | 'fehlt' | 'abweichend' | 'keine' | 'nur-datei' | 'nicht-zuordenbar' | 'fehler'

export interface UebersetzungenZeile {
  fileId: string
  fileName: string | null
  /** Stand VOR einem Schreiben. */
  stand: UebersetzungenStand
  /** Nur im Schreiblauf und nur, wenn geschrieben wurde. */
  aktion?: 'geschrieben' | 'ersetzt'
  /** Sprachen laut Datenbank. */
  sprachen?: string[]
  grund?: string
}

export interface UebersetzungenLauf {
  zeilen: UebersetzungenZeile[]
  zaehler: Record<UebersetzungenStand, number>
  geschrieben: number
  weiterAb: string | null
}

export interface UebersetzungenAuftrag {
  library: Library
  provider: Pick<StorageProvider, 'listItemsById' | 'getBinary' | 'uploadFile' | 'deleteItem'>
  schreiben: boolean
  fileIds?: string[]
  ab?: string
  anzahl: number
}

export const UEBERSETZUNGEN_STAENDE: readonly UebersetzungenStand[] = ['aktuell', 'fehlt', 'abweichend', 'keine', 'nur-datei', 'nicht-zuordenbar', 'fehler']

async function bearbeite(auftrag: UebersetzungenAuftrag, libraryKey: string, dok: IndexDokument, twinDoc: ShadowTwinDocument | undefined): Promise<UebersetzungenZeile> {
  const zeile = { fileId: dok.fileId, fileName: dok.fileName }
  const wahl = waehleIndexTwin(twinDoc, dok)
  if (!wahl.eindeutig) return { ...zeile, stand: 'nicht-zuordenbar', grund: wahl.grund }
  const { twin } = wahl
  const { provider } = auftrag
  const ordnerId = twin.ordnerId ?? (await findShadowTwinFolder(twin.parentId, twin.sourceName, provider as StorageProvider))?.id ?? null
  if (!ordnerId) return { ...zeile, stand: 'nicht-zuordenbar', grund: 'Twin-Ordner fehlt im Verzeichnis — erst twins: "exportieren"' }

  const docMeta = await ladeIndexUebersetzungen(libraryKey, dok.fileId)
  if (!docMeta) return { ...zeile, stand: 'fehler', grund: 'Meta-Dokument nicht mehr im Index' }
  const soll: Pick<UebersetzungenDatei, 'twin' | 'sprachen'> = {
    twin: { art: 'transformation', vorlage: twin.vorlage, sprache: twin.sprache },
    sprachen: sprachenAusDocMeta(docMeta),
  }
  const sprachen = Object.keys(soll.sprachen).sort()
  const vorhanden = (await provider.listItemsById(ordnerId)).find((it) => it.type === 'file' && it.metadata.name === UEBERSETZUNGEN_DATEI_NAME) ?? null
  let ist: UebersetzungenDatei | null = null
  let unlesbar: string | undefined
  if (vorhanden) {
    try {
      ist = leseUebersetzungenDatei(await (await provider.getBinary(vorhanden.id)).blob.text())
    } catch (error) {
      // Nur Formatfehler sind ein Befund ueber die Datei; alles andere reicht der Aufrufer durch.
      if (!(error instanceof UebersetzungenDateiFehler)) throw error
      unlesbar = error.message
    }
  }
  if (sprachen.length === 0) {
    if (!vorhanden) return { ...zeile, stand: 'keine' }
    return { ...zeile, stand: 'nur-datei', grund: 'Die Datenbank fuehrt keine Uebersetzungen, die Datei schon — sie bleibt liegen; bibliothek_aus_verzeichnis uebernimmt sie' }
  }
  if (ist && uebersetzungenGleich(ist, soll)) return { ...zeile, stand: 'aktuell', sprachen }
  const stand: UebersetzungenStand = vorhanden ? 'abweichend' : 'fehlt'
  const grund = unlesbar ? `Vorhandene Datei nicht lesbar: ${unlesbar}` : undefined
  if (!auftrag.schreiben) return { ...zeile, stand, sprachen, ...(grund ? { grund } : {}) }
  const datei: UebersetzungenDatei = {
    format: UEBERSETZUNGEN_FORMAT, formatVersion: UEBERSETZUNGEN_VERSION, geschriebenAm: new Date().toISOString(), ...soll,
  }
  if (vorhanden) await provider.deleteItem(vorhanden.id)
  await provider.uploadFile(ordnerId, new File([serialisiereUebersetzungenDatei(datei)], UEBERSETZUNGEN_DATEI_NAME, { type: 'application/json' }))
  return { ...zeile, stand, aktion: vorhanden ? 'ersetzt' : 'geschrieben', sprachen, ...(grund ? { grund } : {}) }
}

/** Prueft (`schreiben: false`) oder schreibt die Uebersetzungs-Dateien einer Seite von Dokumenten im Index. */
export async function gleicheUebersetzungenAb(auftrag: UebersetzungenAuftrag): Promise<UebersetzungenLauf> {
  const { library } = auftrag
  if (twinBestandExportOffen(library)) {
    throw new Error('Twins liegen noch nicht im Verzeichnis (twins.exportOffen) — erst twins: "exportieren" abschliessen')
  }
  const libraryKey = getVectorCollectionName(library)
  const seite = await listeIndexDokumente({ libraryKey, libraryId: library.id, fileIds: auftrag.fileIds, ab: auftrag.ab, anzahl: auftrag.anzahl })
  const twins = await getShadowTwinsBySourceIds({ libraryId: library.id, sourceIds: seite.dokumente.map((d) => d.fileId) })
  const zaehler = Object.fromEntries(UEBERSETZUNGEN_STAENDE.map((s) => [s, 0])) as Record<UebersetzungenStand, number>
  const zeilen: UebersetzungenZeile[] = []
  for (const dok of seite.dokumente) {
    let zeile: UebersetzungenZeile
    try {
      zeile = await bearbeite(auftrag, libraryKey, dok, twins.get(dok.fileId))
    } catch (error) {
      // Ein Dokument darf den Lauf nicht abbrechen; der Grund steht in der Zeile.
      zeile = { fileId: dok.fileId, fileName: dok.fileName, stand: 'fehler', grund: error instanceof Error ? error.message : String(error) }
    }
    zaehler[zeile.stand] += 1
    zeilen.push(zeile)
  }
  return { zeilen, zaehler, geschrieben: zeilen.filter((z) => z.aktion).length, weiterAb: seite.weiterAb }
}
