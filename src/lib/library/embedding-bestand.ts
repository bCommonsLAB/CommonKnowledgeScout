/**
 * @fileoverview Embedding-Dateien je Dokument und Modell im Twin-Ordner (ADR 0015, E10, E19).
 *
 * @description
 * Gleicht die Vektoren des Index mit den Dateien `emb-<anbieter>-<modell>.bin`
 * in den Twin-Ordnern ab — pruefend oder schreibend, derselbe Weg. Geschrieben
 * wird aus der Datenbank, ohne Embedding-Aufruf. Zugriff auf den Ordner nur
 * ueber das `StorageProvider`-Interface.
 *
 * Kein Schritt raet und kein Schritt loescht fremde Dateien: Was sich nicht
 * belegen laesst, steht als Zeile mit Grund im Ergebnis. Saetze anderer
 * Modelle im selben Ordner bleiben liegen (E19).
 *
 * @module library/embedding-bestand
 */

import { getDefaultEmbeddings } from '@/lib/chat/config'
import { ladeIndexMarkdown, ladeIndexVektoren, listeIndexDokumente, type IndexDokument } from '@/lib/repositories/index-dokumente-repo'
import { getShadowTwinsBySourceIds, type ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import { getVectorCollectionName } from '@/lib/repositories/vector-repo'
import { twinBestandExportOffen } from '@/lib/shadow-twin/shadow-twin-config'
import { findShadowTwinFolder } from '@/lib/storage/shadow-twin'
import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'
import { EmbeddingNichtBaubar, baueEmbeddingDateiAusIndex, belegeTwinStand, type TwinBeleg } from './embeddings/aus-index'
import { EmbeddingDateiFehler, embeddingDateiGleich, leseEmbeddingKopf, serialisiereEmbeddingDatei } from './embeddings/format'
import { anbieterFuerModell, embeddingDateiName, type AnbieterHerkunft } from './embeddings/name'
import { waehleIndexTwin } from './index-twin'

export interface EmbeddingModell {
  anbieter: string
  anbieterHerkunft: AnbieterHerkunft
  modell: string
  dimension: number
  dateiName: string
}

/** Modell der Library. Wirft, wenn Modell oder Dimension fehlen oder der Anbieter unbekannt ist. */
export function embeddingModellDerLibrary(library: Pick<Library, 'config'>): EmbeddingModell {
  const cfg = library.config?.chat?.embeddings as { embeddingModel?: unknown; dimensions?: unknown; embeddingProvider?: unknown } | undefined
  // Wie der Ingest (`getEmbeddingConfig`): Eine Library ohne Angabe bettet mit der Vorgabe des Schemas ein.
  const vorgabe = getDefaultEmbeddings()
  const modell = cfg?.embeddingModel === undefined ? vorgabe.embeddingModel : cfg.embeddingModel
  const dimension = cfg?.dimensions === undefined ? vorgabe.dimensions : cfg.dimensions
  if (typeof modell !== 'string' || modell.trim() === '') throw new Error('chat.embeddings.embeddingModel ist kein Text')
  if (typeof dimension !== 'number' || !Number.isInteger(dimension) || dimension < 1) throw new Error('chat.embeddings.dimensions ist keine ganze Zahl ≥ 1')
  const { anbieter, herkunft } = anbieterFuerModell(modell, cfg?.embeddingProvider)
  return { anbieter, anbieterHerkunft: herkunft, modell, dimension, dateiName: embeddingDateiName(anbieter, modell) }
}

export type EmbeddingStand = 'aktuell' | 'fehlt' | 'veraltet' | 'nicht-belegbar' | 'fehler'
export type EmbeddingAktion = 'geschrieben' | 'ersetzt'

export interface EmbeddingZeile {
  fileId: string
  fileName: string | null
  /** Stand VOR einem Schreiben. */
  stand: EmbeddingStand
  /** Nur im Schreiblauf und nur, wenn geschrieben wurde. */
  aktion?: EmbeddingAktion
  grund?: string
  beleg?: TwinBeleg
  abschnitte?: number
}

export interface EmbeddingLauf {
  modell: EmbeddingModell
  zeilen: EmbeddingZeile[]
  zaehler: Record<EmbeddingStand, number>
  geschrieben: number
  /** `ab` fuer den naechsten Aufruf; null = alle Dokumente im Index gesehen. */
  weiterAb: string | null
}

export type EmbeddingProvider = Pick<StorageProvider, 'listItemsById' | 'getBinary' | 'uploadFile' | 'deleteItem'>

export interface EmbeddingAuftrag {
  library: Library
  provider: EmbeddingProvider
  schreiben: boolean
  fileIds?: string[]
  ab?: string
  /** Dokumente je Aufruf (Zeitlimit des Aufrufers). */
  anzahl: number
}

async function bearbeite(
  auftrag: EmbeddingAuftrag, modell: EmbeddingModell, libraryKey: string, dok: IndexDokument, twinDoc: ShadowTwinDocument | undefined,
): Promise<EmbeddingZeile> {
  const zeile = { fileId: dok.fileId, fileName: dok.fileName }
  const wahl = waehleIndexTwin(twinDoc, dok)
  if (!wahl.eindeutig) return { ...zeile, stand: 'nicht-belegbar', grund: wahl.grund }
  const { twin } = wahl
  const { provider } = auftrag
  const ordnerId = twin.ordnerId ?? (await findShadowTwinFolder(twin.parentId, twin.sourceName, provider as StorageProvider))?.id ?? null
  if (!ordnerId) return { ...zeile, stand: 'nicht-belegbar', grund: 'Twin-Ordner fehlt im Verzeichnis — erst twins: "exportieren"' }

  const vorhanden = (await provider.listItemsById(ordnerId)).find((it) => it.type === 'file' && it.metadata.name === modell.dateiName) ?? null
  let bytes: Uint8Array | null = null
  let fingerabdruckVorhanden: string | null = null
  let unlesbar: string | undefined
  if (vorhanden) {
    bytes = new Uint8Array(await (await provider.getBinary(vorhanden.id)).blob.arrayBuffer())
    try {
      fingerabdruckVorhanden = leseEmbeddingKopf(bytes).kopf.twin.fingerabdruck
    } catch (error) {
      // Nur Formatfehler sind ein Befund ueber die Datei; alles andere reicht der Aufrufer durch.
      if (!(error instanceof EmbeddingDateiFehler)) throw error
      unlesbar = error.message
      bytes = null
    }
  }

  const beleg = await belegeTwinStand({
    twinMarkdown: twin.markdown, twinUpdatedAt: twin.updatedAt, upsertedAt: dok.upsertedAt, fingerabdruckVorhanden,
    ladeIndexMarkdown: () => ladeIndexMarkdown(libraryKey, dok.fileId),
  })
  if (!beleg) {
    return {
      ...zeile, stand: vorhanden && !unlesbar ? 'veraltet' : 'nicht-belegbar',
      grund: 'Twin wurde nach dem Einbetten geaendert; welcher Text eingebettet ist, laesst sich nicht belegen — index_aktualisieren, danach erneut schreiben',
    }
  }
  const datei = baueEmbeddingDateiAusIndex({
    vektoren: await ladeIndexVektoren(libraryKey, dok.fileId),
    anbieter: modell.anbieter, modell: modell.modell, dimension: modell.dimension, twin,
  })
  const abschnitte = datei.kopf.abschnitte.length
  if (bytes && embeddingDateiGleich(bytes, datei)) return { ...zeile, stand: 'aktuell', beleg, abschnitte }
  const stand: EmbeddingStand = vorhanden ? 'veraltet' : 'fehlt'
  const grund = unlesbar ? `Vorhandene Datei nicht lesbar: ${unlesbar}` : undefined
  if (!auftrag.schreiben) return { ...zeile, stand, beleg, abschnitte, ...(grund ? { grund } : {}) }
  if (vorhanden) await provider.deleteItem(vorhanden.id)
  await provider.uploadFile(ordnerId, new File([serialisiereEmbeddingDatei(datei)], modell.dateiName, { type: 'application/octet-stream' }))
  return { ...zeile, stand, aktion: vorhanden ? 'ersetzt' : 'geschrieben', beleg, abschnitte, ...(grund ? { grund } : {}) }
}

/** Prueft (`schreiben: false`) oder schreibt die Embedding-Dateien einer Seite von Dokumenten. */
export async function gleicheEmbeddingsAb(auftrag: EmbeddingAuftrag): Promise<EmbeddingLauf> {
  const { library } = auftrag
  if (twinBestandExportOffen(library)) {
    throw new Error('Twins liegen noch nicht im Verzeichnis (twins.exportOffen) — erst twins: "exportieren" abschliessen')
  }
  const modell = embeddingModellDerLibrary(library)
  const libraryKey = getVectorCollectionName(library)
  const seite = await listeIndexDokumente({ libraryKey, libraryId: library.id, fileIds: auftrag.fileIds, ab: auftrag.ab, anzahl: auftrag.anzahl })
  const twins = await getShadowTwinsBySourceIds({ libraryId: library.id, sourceIds: seite.dokumente.map((d) => d.fileId) })
  const zaehler: Record<EmbeddingStand, number> = { aktuell: 0, fehlt: 0, veraltet: 0, 'nicht-belegbar': 0, fehler: 0 }
  const zeilen: EmbeddingZeile[] = []
  for (const dok of seite.dokumente) {
    let zeile: EmbeddingZeile
    try {
      zeile = await bearbeite(auftrag, modell, libraryKey, dok, twins.get(dok.fileId))
    } catch (error) {
      // Ein Dokument darf den Lauf nicht abbrechen; der Grund steht in der Zeile.
      const grund = error instanceof Error ? error.message : String(error)
      zeile = { fileId: dok.fileId, fileName: dok.fileName, stand: error instanceof EmbeddingNichtBaubar ? 'nicht-belegbar' : 'fehler', grund }
    }
    zaehler[zeile.stand] += 1
    zeilen.push(zeile)
  }
  return { modell, zeilen, zaehler, geschrieben: zeilen.filter((z) => z.aktion).length, weiterAb: seite.weiterAb }
}
