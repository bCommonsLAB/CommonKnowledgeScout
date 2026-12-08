/**
 * Freigabe aus dem Shadow Twin einer Datei lesen (E16, Welle F1).
 *
 * Ort des Feldes: das Frontmatter des Transkripts; gibt es eine Transformation,
 * steht es dort auch (Twin-Datei-Contract §3.2c). Bilder und Markdown-Quellen
 * (auch Sammeldateien) haben kein Transkript: Ihr erster Twin ist die
 * Transformation, dort steht das Feld.
 *
 * Gelesen wird das gespeicherte Frontmatter der Twin-Records (dieselbe
 * Fassung wie die Twin-Datei, ein Schreibstempel fuer beide).
 */

import { parseFrontmatter } from '@/lib/markdown/frontmatter'
import {
  FREIGABE_FELD,
  FreigabeFehler,
  freigabeDerDatei,
  haeltMindestEin,
  type Freigabe,
  type FreigabeDerDatei,
} from '@/lib/freigabe/freigabe'
import {
  readTranscriptRecord,
  type ShadowTwinArtifactRecord,
  type ShadowTwinDocument,
} from '@/lib/repositories/shadow-twin-repo'

function frontmatterVon(record: ShadowTwinArtifactRecord): Record<string, unknown> {
  return record.frontmatter ?? parseFrontmatter(record.markdown).meta
}

/** Alle Markdown-Twins einer Datei, Transkript zuerst, mit einem Namen fuer Fehlertexte. */
function twinsDerDatei(doc: ShadowTwinDocument): Array<{ wo: string; record: ShadowTwinArtifactRecord }> {
  const liste: Array<{ wo: string; record: ShadowTwinArtifactRecord }> = []
  const transkript = readTranscriptRecord(doc)
  if (transkript) liste.push({ wo: `Transkript von „${doc.sourceName}“`, record: transkript })
  for (const [template, sprachen] of Object.entries(doc.artifacts?.transformation ?? {})) {
    for (const [sprache, record] of Object.entries(sprachen ?? {})) {
      if (record && typeof record.markdown === 'string') {
        liste.push({ wo: `Transformation ${template}.${sprache} von „${doc.sourceName}“`, record })
      }
    }
  }
  return liste
}

/** Frontmatter eines Twins mit einem Namen fuer Fehlertexte. */
export interface TwinFrontmatter {
  wo: string
  frontmatter: Record<string, unknown>
}

/**
 * Die eine Regel ueber alle Twins einer Datei (Datenbank oder Twin-Ordner):
 * - `null`: keine Twins (der erste Twin setzt den Wert).
 * - Fehlt das Feld ueberall, greift die Bestandsregel („oeffentlich").
 * - Nennen zwei Twins verschiedene Werte, ist das ein Fehler: Die Freigabe
 *   gilt je Datei, nicht je Twin.
 * `quelle` nennt die Datei im Text der Bestandsregel.
 */
export function freigabeAusFrontmattern(twins: readonly TwinFrontmatter[], quelle: string): FreigabeDerDatei | null {
  if (twins.length === 0) return null
  const gesetzt: Array<{ wo: string; freigabe: Freigabe }> = []
  for (const { wo, frontmatter } of twins) {
    const gelesen = freigabeDerDatei(frontmatter[FREIGABE_FELD], wo)
    if (!gelesen.ausBestandsregel) gesetzt.push({ wo, freigabe: gelesen.freigabe })
  }
  if (gesetzt.length === 0) return freigabeDerDatei(undefined, quelle)
  const abweichend = gesetzt.find((g) => g.freigabe !== gesetzt[0].freigabe)
  if (abweichend) {
    throw new FreigabeFehler(
      `Widersprüchliche Freigabe: ${gesetzt[0].wo} sagt „${gesetzt[0].freigabe}“, ${abweichend.wo} sagt „${abweichend.freigabe}“.`,
    )
  }
  return { freigabe: gesetzt[0].freigabe, ausBestandsregel: false }
}

/**
 * Freigabe einer Datei aus ihrem Twin-Dokument in der Datenbank.
 * Es gilt das Transkript; ohne Transkript die Transformationen
 * (`freigabeAusFrontmattern`).
 */
export function freigabeAusTwinDokument(doc: ShadowTwinDocument | null | undefined): FreigabeDerDatei | null {
  if (!doc) return null
  return freigabeAusFrontmattern(frontmatterDerTwins(doc), doc.sourceName)
}

/** Frontmatter aller Markdown-Twins einer Datei (Transkript zuerst); ohne Dokument leer. */
export function frontmatterDerTwins(doc: ShadowTwinDocument | null | undefined): TwinFrontmatter[] {
  if (!doc) return []
  return twinsDerDatei(doc).map(({ wo, record }) => ({ wo, frontmatter: frontmatterVon(record) }))
}

/** Eine Datei, deren Freigabe lockerer ist als die Mindest-Freigabe der Library. */
export interface LockerereDatei {
  sourceId: string
  sourceName: string
  parentId: string
  freigabe: Freigabe
  /** Feld fehlt, es gilt die Bestandsregel. */
  ausBestandsregel: boolean
}

/** Eine Datei, deren Freigabe nicht lesbar ist (unbekannter oder widerspruechlicher Wert). */
export interface UnlesbareFreigabe {
  sourceId: string
  sourceName: string
  fehler: string
}

/**
 * Welche Dateien sind lockerer als `mindest`? Erhoeht jemand die
 * Mindest-Freigabe, listet KnowledgeScout sie auf, statt sie still zu aendern.
 * Unlesbare Werte stehen getrennt, damit sie nicht verschwinden.
 */
export function dateienLockererAls(
  docs: readonly ShadowTwinDocument[],
  mindest: Freigabe,
): { lockerer: LockerereDatei[]; unlesbar: UnlesbareFreigabe[] } {
  const lockerer: LockerereDatei[] = []
  const unlesbar: UnlesbareFreigabe[] = []
  for (const doc of docs) {
    try {
      const gelesen = freigabeAusTwinDokument(doc)
      if (!gelesen || haeltMindestEin(gelesen.freigabe, mindest)) continue
      lockerer.push({
        sourceId: doc.sourceId,
        sourceName: doc.sourceName,
        parentId: doc.parentId,
        freigabe: gelesen.freigabe,
        ausBestandsregel: gelesen.ausBestandsregel,
      })
    } catch (err) {
      if (!(err instanceof FreigabeFehler)) throw err
      unlesbar.push({ sourceId: doc.sourceId, sourceName: doc.sourceName, fehler: err.message })
    }
  }
  lockerer.sort((a, b) => a.sourceName.localeCompare(b.sourceName))
  return { lockerer, unlesbar }
}
