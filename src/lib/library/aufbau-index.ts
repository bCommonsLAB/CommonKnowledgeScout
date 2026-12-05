/**
 * @fileoverview Index einer Library aus Twin-Dateien und Embedding-Dateien aufbauen (ADR 0015, Stufe 2).
 *
 * @description
 * Seitenweise ueber die Twin-Familien der Instanz (nach dem Twin-Import aus
 * dem Ordner): je Familie entscheidet `befundeDokument`, schreibend wird
 * aufgebaut bzw. herausgenommen. Aufgebaut wird ueber den Ingest
 * (`IngestionService.upsertMarkdown`) mit der Einbettung aus der Datei — kein
 * Sprachmodell, kein Embedding-Aufruf; Meta-Dokument, Facetten und
 * Veroeffentlichung entstehen auf demselben Weg wie bei jedem Ingest.
 * Nachgezogen wird nur, was sich im Ordner geaendert hat (Vermerk
 * `verzeichnisAufbau` am Index-Eintrag, E14).
 *
 * @module library/aufbau-index
 */

import { IngestionService } from '@/lib/chat/ingestion-service'
import { fordereTeppichAuffrischungNachArbeit } from '@/lib/external-jobs/teppich-auffrischung'
import { INGEST_META_SOURCE_FILE_NAME_KEY } from '@/lib/ingestion/ingest-meta-keys'
import { ladeIndexStaende, vermerkeAufbau } from '@/lib/repositories/index-aufbau-vermerk'
import { listeTwinFamilien } from '@/lib/repositories/twin-familien-seite'
import { deleteVectorsByFileId, getVectorCollectionName } from '@/lib/repositories/vector-repo'
import type { StorageItem, StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'
import { befundeDokument, type AufbauBefund, type AufbauStand } from './aufbau-dokument'
import { medienAusSammeldatei, vermerkeQuellenAusTwin } from './aufbau-quellen'
import { setzeUebersetzungen, uebersetzungenZeile, type AufbauUebersetzungenZeile } from './aufbau-uebersetzungen'
import { embeddingModellDerLibrary, type EmbeddingModell } from './embedding-bestand'
import { erstelleUmschreiber, setzeMedienAdressen, type MedienUmschreiber, type MedienUmschreibung } from './aufbau-medien'
import { listeMedienImOrdner } from './medien/ordner'

export interface AufbauZeile {
  sourceId: string
  quelle: string
  /** Stand VOR einem Schreiben. */
  stand: AufbauStand
  grund?: string
  vorlage?: string
  sprache?: string
  /** Nur im Schreiblauf. */
  aktion?: 'aufgebaut' | 'herausgenommen'
  chunks?: number
  /** Nur im Schreiblauf: Zahl der Quellen der Sammeldatei, vermerkt aus `_source_files` (0 = keine Sammeldatei). */
  quellen?: number
  /** Nur im Schreiblauf: Zahl der Eintraege aus `_media_files` der Sammeldatei, wenn die Twin-Datei sie nicht traegt. */
  medienAusSammeldatei?: number
  /** `uebersetzungen.json` im Twin-Ordner: vorhanden | uebernommen | keine-datei | anderer-twin | unlesbar. */
  uebersetzungen?: AufbauUebersetzungenZeile
  /** Nur im Schreiblauf: Medien-Adressen im Meta-Dokument (umgeschrieben, ohneKopie, nichtHochgeladen). */
  medien?: MedienUmschreibung
  fehler?: string
}

export interface AufbauIndexLauf {
  modell: Pick<EmbeddingModell, 'anbieter' | 'modell' | 'dimension' | 'dateiName'>
  /** Ohne `nicht-im-index` (Familien, die weder der Ordner noch der Index im Index fuehrt) — die stehen nur im Zaehler. */
  zeilen: AufbauZeile[]
  zaehler: Record<AufbauStand, number>
  aufgebaut: number
  herausgenommen: number
  weiterAb: string | null
}

export interface AufbauIndexAuftrag {
  library: Library
  userEmail: string
  provider: StorageProvider
  schreiben: boolean
  sourceIds?: string[]
  ab?: string
  anzahl: number
}

async function schreibe(auftrag: AufbauIndexAuftrag, libraryKey: string, umschreiber: MedienUmschreiber, zeile: AufbauZeile, befund: AufbauBefund, doc: { sourceId: string; sourceName: string; parentId: string }): Promise<void> {
  if (befund.stand === 'herauszunehmen') {
    await deleteVectorsByFileId(libraryKey, doc.sourceId)
    zeile.aktion = 'herausgenommen'
    return
  }
  const plan = befund.plan
  if (befund.stand !== 'aufzubauen' || !plan) return
  // Sammeldatei: Quellen vor dem Ingest vermerken, sonst fehlen Anhaenge, Folien und Cover aus den Quellen.
  zeile.quellen = await vermerkeQuellenAusTwin({
    libraryId: auftrag.library.id, userEmail: auftrag.userEmail, provider: auftrag.provider,
    sourceId: doc.sourceId, sourceName: doc.sourceName, parentId: doc.parentId, twinMarkdown: plan.twinMarkdown,
  })
  const meta: Record<string, unknown> = { [INGEST_META_SOURCE_FILE_NAME_KEY]: doc.sourceName, publication: plan.publication }
  // Aeltere Twins tragen `_media_files` nicht — dann aus der Sammeldatei, sonst fehlt das Cover.
  const medien = await medienAusSammeldatei({ provider: auftrag.provider, sourceId: doc.sourceId, sourceName: doc.sourceName, twinMarkdown: plan.twinMarkdown })
  if (medien) {
    meta._media_files = medien
    zeile.medienAusSammeldatei = medien.length
  }
  const ergebnis = await IngestionService.upsertMarkdown(
    auftrag.userEmail, auftrag.library.id, doc.sourceId, doc.sourceName, plan.twinMarkdown, meta,
    undefined, auftrag.provider, plan.twinOrdnerId, doc.parentId, undefined, plan.einbettung,
  )
  // Uebersetzungen aus der Datei — vor dem Vermerk, sonst gaelte ein halber Aufbau als aktuell.
  zeile.uebersetzungen = await setzeUebersetzungen(libraryKey, doc.sourceId, plan.uebersetzungen)
  // Adressen auf Medien einer anderen Library (Kopie im Ordner, Schritt medien) auf die eigene Ablage.
  zeile.medien = await setzeMedienAdressen(libraryKey, doc.sourceId, umschreiber)
  await vermerkeAufbau(libraryKey, doc.sourceId, { verzeichnisAufbau: plan.dateiStand, upsertedAt: plan.indexedAt })
  zeile.aktion = 'aufgebaut'
  zeile.chunks = ergebnis.chunksUpserted
}

/** Prueft (`schreiben: false`) oder baut eine Seite von Twin-Familien in den Index. */
export async function baueIndexAusVerzeichnis(auftrag: AufbauIndexAuftrag): Promise<AufbauIndexLauf> {
  const { library } = auftrag
  const modell = embeddingModellDerLibrary(library)
  const libraryKey = getVectorCollectionName(library)
  const seite = await listeTwinFamilien({ libraryId: library.id, sourceIds: auftrag.sourceIds, ab: auftrag.ab, anzahl: auftrag.anzahl })
  const staende = await ladeIndexStaende(libraryKey, seite.familien.map((f) => f.sourceId))
  const elternCache = new Map<string, StorageItem[]>()
  const umschreiber = auftrag.schreiben ? erstelleUmschreiber(library.id, await listeMedienImOrdner(auftrag.provider)) : null
  const zaehler = Object.fromEntries(
    (['aktuell', 'aufzubauen', 'herauszunehmen', 'nicht-im-index', 'ohne-vermerk', 'nicht-eindeutig', 'embedding-fehlt', 'embedding-veraltet', 'datei-fehlt', 'fehler'] as const)
      .map((s) => [s, 0]),
  ) as Record<AufbauStand, number>
  const zeilen: AufbauZeile[] = []
  for (const doc of seite.familien) {
    const zeile: AufbauZeile = { sourceId: doc.sourceId, quelle: doc.sourceName, stand: 'fehler' }
    try {
      if (!doc.parentId || !doc.sourceName) throw new Error('Twin ohne Dateinamen oder Ordner der Quelle in der Datenbank')
      let eltern = elternCache.get(doc.parentId)
      if (!eltern) {
        eltern = await auftrag.provider.listItemsById(doc.parentId)
        elternCache.set(doc.parentId, eltern)
      }
      const befund = await befundeDokument({ doc, eltern, provider: auftrag.provider, modell, indexStand: staende.get(doc.sourceId) })
      Object.assign(zeile, { stand: befund.stand }, befund.grund ? { grund: befund.grund } : {},
        befund.plan ? { vorlage: befund.plan.vorlage, sprache: befund.plan.sprache, uebersetzungen: uebersetzungenZeile(befund.plan.uebersetzungen, false) } : {})
      if (umschreiber) await schreibe(auftrag, libraryKey, umschreiber, zeile, befund, doc)
    } catch (error) {
      // Ein Dokument darf den Lauf nicht abbrechen; der Grund steht in der Zeile.
      zeile.fehler = error instanceof Error ? error.message : String(error)
    }
    zaehler[zeile.stand] += 1
    if (zeile.stand !== 'nicht-im-index') zeilen.push(zeile)
  }
  const herausgenommen = zeilen.filter((z) => z.aktion === 'herausgenommen').length
  if (herausgenommen > 0) {
    // Der Ingest fordert die Auffrischung selbst an; das Herausnehmen nicht.
    await fordereTeppichAuffrischungNachArbeit({ library, libraryId: library.id, userEmail: auftrag.userEmail, anlass: 'bibliothek_aus_verzeichnis' })
  }
  return {
    modell: { anbieter: modell.anbieter, modell: modell.modell, dimension: modell.dimension, dateiName: modell.dateiName },
    zeilen, zaehler, aufgebaut: zeilen.filter((z) => z.aktion === 'aufgebaut').length, herausgenommen, weiterAb: seite.weiterAb,
  }
}
