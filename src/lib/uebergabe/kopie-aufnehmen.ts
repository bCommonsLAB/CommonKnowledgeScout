/**
 * @fileoverview Die eben uebergebene Kopie in Galerie und Suche von B aufnehmen
 * (Vorhaben 5, BR7, Owner-Entscheid 22.12.2026 zu Pruefpunkt P3).
 *
 * Startet fuer GENAU die neue Quelle einen Ingest-Job mit der vorhandenen
 * Transformation — derselbe Job wie `index_aktualisieren`, aber ohne dessen
 * Stufe `einrichten`: Das Recht haengt an der Uebergabe (`pruefeAufnahmeRecht`).
 *
 * Die Kopie ist zu diesem Zeitpunkt schon geschrieben. Ein Fehler hier bricht
 * sie nicht ab, sondern steht im Ergebnis (`status: 'fehler'`) mit dem Grund;
 * auch „keine Transformation“ und „Uebergabe unvollstaendig“ werden genannt.
 *
 * @module uebergabe
 */
import 'server-only'
import { enqueueIngestOnlyJob } from '@/lib/external-jobs/enqueue-ingest-job'
import { waehleTransformation } from '@/lib/mcp/transformation-waehlen'
import { getShadowTwinsBySourceIds } from '@/lib/repositories/shadow-twin-repo'
import type { TransferErgebnis } from '@/lib/shadow-twin/transfer-family'
import { pruefeAufnahmeRecht } from './uebergabe-rechte'

export type Aufnahme =
  | { status: 'gestartet'; jobId: string; vorlage: string; sprache: string }
  | { status: 'uebersprungen'; grund: string }
  | { status: 'fehler'; grund: string }

const text = (e: unknown) => (e instanceof Error ? e.message : String(e))

export async function nimmKopieAuf(args: {
  userEmail: string
  nachLibraryId: string
  zielOrdnerId: string
  ergebnis: TransferErgebnis
  sprache: string
}): Promise<Aufnahme> {
  const { userEmail, nachLibraryId, zielOrdnerId, ergebnis, sprache } = args
  const neu = ergebnis.neueSourceId
  if (ergebnis.vorschau || neu === null) return { status: 'uebersprungen', grund: 'keine Kopie geschrieben (Vorschau)' }
  const gescheitert = ergebnis.schritte.find((s) => s.status === 'fehler')
  if (gescheitert) return { status: 'uebersprungen', grund: `Übergabe unvollständig (Schritt ${gescheitert.schritt}) — erst den Stand prüfen` }
  try {
    await pruefeAufnahmeRecht({ userEmail, nachLibraryId, sourceId: neu, uebergebeneSourceIds: [neu] })
    const doc = (await getShadowTwinsBySourceIds({ libraryId: nachLibraryId, sourceIds: [neu] })).get(neu)
    if (!doc) return { status: 'uebersprungen', grund: 'kein Twin-Dokument in der Ziel-Library — nur die Datei wurde kopiert' }
    const wahl = waehleTransformation(doc.artifacts.transformation ?? {}, sprache)
    if (!wahl) return { status: 'uebersprungen', grund: `keine Transformation in Sprache „${sprache}“ — zuerst transformieren` }
    const { jobId } = await enqueueIngestOnlyJob({
      libraryId: nachLibraryId, userEmail, targetLanguage: sprache, template: wahl.template,
      source: { itemId: neu, parentId: zielOrdnerId, name: ergebnis.plan.quelle.name },
    })
    return { status: 'gestartet', jobId, vorlage: wahl.template, sprache }
  } catch (e) {
    return { status: 'fehler', grund: text(e) }
  }
}
