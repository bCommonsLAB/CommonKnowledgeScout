/**
 * @fileoverview Schnittstellen der Domaene Twin-Index (Welle P5).
 *
 * Zwei Umsetzungen je Schnittstelle: MongoDB (eine Sammlung je Library,
 * `shadow_twins__<libraryId>`) und SQL (eine Tabelle `shadow_twins` mit Spalte
 * `library_id`, `src/lib/db/schema/shadow-twins.ts`). Die Fassaden
 * (`shadow-twin-repo.ts` und die kleinen Repos daneben) pruefen Eingaben,
 * waehlen ueber `waehleUmsetzung()` und behalten Namen und Signaturen.
 *
 * Ein- und Ausgaben sind einfache Daten: Twin-Dokumente in der Form des
 * MongoDB-Dokuments ohne `_id`, Artefakte ueber ihren {@link ArtifactKey}.
 * Keine Filter- oder Pfad-Formen eines Treibers.
 */

import 'server-only'
import type { ArtifactKey } from '@/lib/shadow-twin/artifact-types'
import type { Quellkennung } from '@/lib/shadow-twin/quellkennung'
import type { IndexVermerk } from './shadow-twin-index-vermerk'
import type {
  KorrekturRohZeile, MongoBinaryFragment, ShadowTwinArtifactRecord, ShadowTwinCheckStand, ShadowTwinDocument,
} from './shadow-twin-repo'
import type { TransformationRoh } from './shadow-twin-transformationen'

/**
 * Ort eines Artefakts im Twin-Dokument als Punkt-Pfad (`artifacts.transcript`,
 * `artifacts.transformation.<vorlage>.<sprache>`). Beide Umsetzungen zerlegen
 * ihn an den Punkten — so bleibt auch eine Vorlage mit Punkt im Namen gleich
 * abgelegt (MongoDB verschachtelt dann tiefer).
 */
export function buildArtifactPath(key: ArtifactKey): string {
  if (key.kind === 'transcript') {
    // Transkript ist sprach-neutral: EIN Pfad pro Quelle, unabhaengig von targetLanguage.
    return `artifacts.transcript`
  }
  const templateName = key.templateName || 'unknown'
  return `artifacts.transformation.${templateName}.${key.targetLanguage}`
}

/** Kopf eines Twins, den jeder anlegende Schreibweg mitgibt. */
export interface TwinKopf {
  userEmail: string
  sourceName: string
  parentId: string
}

/** Kern: Twin-Dokumente lesen, Artefakte und Bild-Fragmente schreiben. */
export interface ShadowTwinSpeicher {
  lies(libraryId: string, sourceId: string): Promise<ShadowTwinDocument | null>
  liesViele(libraryId: string, sourceIds: string[]): Promise<ShadowTwinDocument[]>
  liesAlle(libraryId: string): Promise<ShadowTwinDocument[]>
  /** Twins, an denen `artifacts.transformation` steht. */
  liesMitTransformationen(libraryId: string): Promise<ShadowTwinDocument[]>
  /** `markdown` am Ort des Artefakts; undefined, wenn Twin oder Artefakt fehlen. */
  liesArtefaktMarkdown(libraryId: string, sourceId: string, key: ArtifactKey): Promise<unknown>
  /**
   * Legt den Twin an oder ersetzt das Artefakt (anlegen oder ersetzen): Kopf,
   * `updatedAt`, Artefakt und — falls gegeben — `binaryFragments` immer;
   * `createdAt` und `filesystemSync` nur beim Anlegen.
   */
  schreibeArtefakt(args: {
    libraryId: string; sourceId: string; kopf: TwinKopf; key: ArtifactKey
    record: ShadowTwinArtifactRecord; binaryFragments?: Array<Record<string, unknown>>; jetzt: string
  }): Promise<void>
  /** Setzt `markdown`, `frontmatter`, `updatedAt` am Artefakt und `updatedAt` am Twin; ohne Twin nichts. */
  aendereArtefaktText(args: {
    libraryId: string; sourceId: string; key: ArtifactKey
    markdown: string; frontmatter: Record<string, unknown> | undefined; jetzt: string
  }): Promise<void>
  /** Entfernt ein Artefakt und setzt `updatedAt`; false, wenn es nicht da war. */
  entferneArtefakt(libraryId: string, sourceId: string, key: ArtifactKey, jetzt: string): Promise<boolean>
  /** Entfernt mehrere Artefakte eines Twins und setzt `updatedAt`. */
  entferneArtefakte(libraryId: string, sourceId: string, keys: ArtifactKey[], jetzt: string): Promise<void>
  loesche(libraryId: string, sourceId: string): Promise<void>
  /** Kein Anlegen; false, wenn der Twin fehlt. */
  setzeQuellkennung(libraryId: string, sourceId: string, quellkennung: Quellkennung, jetzt: string): Promise<boolean>
  /** Ersetzt das Fragment gleichen Namens (sonst angehaengt); legt den Twin bei Bedarf an. */
  ersetzeFragment(libraryId: string, sourceId: string, fragment: MongoBinaryFragment, jetzt: string): Promise<void>
  /** Erstes Fragment der Library, dessen Name, Originalname oder Hash passt (ohne Gross-/Kleinschreibung). */
  findeFragment(libraryId: string, suche: { name: string; hash?: string }): Promise<Record<string, unknown> | null>
  /** Quellen mit `korrektur_auftrag` (Text) im Frontmatter des Transkripts oder einer Transformation. */
  korrekturKandidaten(libraryId: string): Promise<KorrekturRohZeile[]>
}

/** Ort einer Quelle nach Umbenennen oder Verschieben (`shadow-twin-location.ts`). */
export interface TwinOrt {
  sourceName: string
  parentId: string
  /** Neue Kennung der Quelle, wenn sie sich geaendert hat. */
  neueSourceId?: string
}

/** Schreibwege der kleinen Repos neben `shadow-twin-repo.ts`. */
export interface ShadowTwinPflege {
  /** Merker des Fingerabdruck-Tors; `null` entfernt ihn. Setzt `updatedAt` NICHT. */
  setzeCheckStand(libraryId: string, sourceId: string, checkStand: ShadowTwinCheckStand | null): Promise<void>
  gibtEs(libraryId: string, sourceId: string): Promise<boolean>
  /** false, wenn der Twin fehlt. */
  setzeOrt(libraryId: string, sourceId: string, ort: TwinOrt, jetzt: string): Promise<boolean>
  /** Anlegen oder ersetzen von Kopf und `compositeSources`; `artifacts` beim Anlegen leer. */
  setzeSammeldatei(args: { libraryId: string; sourceId: string; kopf: TwinKopf; quellenIds: string[]; jetzt: string }): Promise<void>
  /** false, wenn der Twin fehlt. */
  setzeQuellFrontmatter(libraryId: string, sourceId: string, wert: NonNullable<ShadowTwinDocument['sourceFrontmatter']>, jetzt: string): Promise<boolean>
  /** Neuer Twin; wirft, wenn es ihn schon gibt (eindeutig wie in MongoDB). */
  legeAn(doc: ShadowTwinDocument): Promise<void>
}

/**
 * Lesewege der kleinen Repos. Reihenfolge wie in MongoDB, wo sie zaehlt
 * (Name, Kennung: Byte-Reihenfolge wie dort); sonst nach Anlage.
 */
export interface ShadowTwinAbfragen {
  /** Transformationen mit `frontmatter.indexed === true` als Zeilen. */
  indexVermerke(libraryId: string, sourceIds?: string[]): Promise<IndexVermerk[]>
  /** Twins mit der Transformation `template`/`language`, nach `sourceName`. */
  transformationenNachVorlage(args: { libraryId: string; template: string; language: string; sourceIds?: string[] }): Promise<TransformationRoh[]>
  /** Sammeldateien, deren `compositeSources` die Quelle enthalten, nach `sourceName`. */
  sammeldateienMitQuelle(libraryId: string, sourceId: string): Promise<ShadowTwinDocument[]>
  /** Twins mit passender Inhalts-Kennung oder passendem Namen; ohne `mitArtefakten` nur der Kopf. */
  quellKandidaten(args: { libraryId: string; hashes: string[]; namen: string[]; mitArtefakten: boolean; limit: number }): Promise<ShadowTwinDocument[]>
  /** Nach `sourceId`, ab (ausschliesslich) `ab`, hoechstens `grenze`; ohne `binaryFragments` und `sourceFrontmatter`. */
  familienSeite(args: { libraryId: string; sourceIds?: string[]; ab?: string; grenze: number }): Promise<ShadowTwinDocument[]>
  /** Je Twin Zahlen ohne Markdown (`bestand-zaehlen.ts`). */
  bestand(libraryId: string): Promise<Record<string, unknown>[]>
  /** Je Twin Laenge des Transkripts und Modelle (`textumfang-zaehlen.ts`). */
  umfang(libraryId: string, sourceIds: readonly string[] | null): Promise<Record<string, unknown>[]>
}
