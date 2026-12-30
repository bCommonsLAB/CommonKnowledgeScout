/**
 * Feldpflege: ein veröffentlichter Eintrag mit Quelldatei und Twin.
 *
 * Die Datei ist die Wahrheit (ADR 0015): Aktuelle Werte kommen aus ihr. Fehlt
 * ein Feld dort (Einträge aus einer Vorlage), gilt der Wert der Transformation.
 */

import 'server-only'
import type { Library } from '@/types/library'
import { parseFacetDefs } from '@/lib/chat/dynamic-facets'
import { GESPERRTE_FELDER } from '@/lib/mcp/website-felder'
import { parseFrontmatter } from '@/lib/markdown/frontmatter'
import { indexOrtFuer, type IndexOrt } from '@/lib/repositories/index-ort'
import { getShadowTwinsBySourceIds, type ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import { aggregateFacets, getMetaByFileId } from '@/lib/repositories/vector-repo'
import { parseSecretaryMarkdownStrict } from '@/lib/secretary/response-parser'
import { selectShadowTwinArtifact, type SelectedShadowTwinArtifact } from '@/lib/shadow-twin/shadow-twin-select'
import { getServerProvider } from '@/lib/storage/server-provider'
import type { StorageItem, StorageProvider } from '@/lib/storage/types'
import { FeldpflegeFehler } from './fehler'
import { alsText, baueOptionen, nameVon, type PflegbaresFeld, type PflegeOption } from './werte'

/** Sprache der Transformation, aus der die Galerie gebaut wird (wie `dokument_felder_setzen`). */
const SPRACHE = 'de'

export interface PflegeEintrag {
  ort: IndexOrt
  provider: StorageProvider
  /** Quelldatei mit der Version, die VOR dem Inhalt gelesen wurde. */
  datei: StorageItem
  version: string | undefined
  text: string
  meta: Record<string, unknown>
  twin: { doc: ShadowTwinDocument; artefakt: SelectedShadowTwinArtifact } | null
  twinMeta: Record<string, unknown>
}

/** Die pflegbaren Felder der Library; ein Feld, das die Pipeline verwaltet, ist ein Einrichtungsfehler. */
export function pflegbareFelder(library: Library): PflegbaresFeld[] {
  const felder = parseFacetDefs(library).filter((def): def is PflegbaresFeld => def.pflege !== undefined)
  const gesperrt = felder.find((def) => GESPERRTE_FELDER.has(def.metaKey))
  if (gesperrt) {
    throw new FeldpflegeFehler(`„${nameVon(gesperrt)}“ wird automatisch verwaltet und kann nicht zum Pflegen freigegeben werden. Bitte in den Einstellungen der Library ändern.`, 'nur_lesen')
  }
  return felder
}

async function ladeDatei(provider: StorageProvider, fileId: string): Promise<{ datei: StorageItem; text: string }> {
  let datei: StorageItem
  try {
    datei = await provider.getItemById(fileId)
  } catch (error) {
    const { status, code } = error as { status?: number; code?: string }
    if (status === 404 || code === 'NOT_FOUND') throw new FeldpflegeFehler('Die Quelldatei zu diesem Eintrag gibt es nicht mehr.', 'nicht_gefunden', { cause: error })
    throw error
  }
  if (datei.type !== 'file' || !/\.md$/i.test(datei.metadata.name)) {
    throw new FeldpflegeFehler('Die Quelle dieses Eintrags ist keine Textdatei. Hier lassen sich keine Felder ändern.', 'nur_lesen')
  }
  const { blob } = await provider.getBinary(fileId)
  return { datei, text: new TextDecoder('utf-8', { ignoreBOM: true }).decode(await blob.arrayBuffer()) }
}

/** Ohne eindeutigen Dateikopf wuerde das Setzen einen zweiten voranstellen; dann lieber nichts aendern. */
function pruefeKopf(text: string): void {
  const fehler = parseSecretaryMarkdownStrict(text).errors
  if (!/^---\r?\n[\s\S]*?\r?\n---(\r?\n|$)/.test(text) || fehler.length > 0) {
    throw new FeldpflegeFehler('Der Kopf der Quelldatei ist nicht lesbar. Bitte die Datei im Archiv prüfen lassen.', 'nur_lesen')
  }
}

function waehleTwin(doc: ShadowTwinDocument | undefined): PflegeEintrag['twin'] {
  if (!doc) return null
  const artefakt = selectShadowTwinArtifact(doc, 'transformation', SPRACHE)
  if (artefakt) return { doc, artefakt }
  if (Object.values(doc.artifacts.transformation ?? {}).some((sprachen) => sprachen && Object.keys(sprachen).length > 0)) {
    throw new FeldpflegeFehler('Zu diesem Eintrag gibt es keine deutsche Fassung. Hier lassen sich keine Felder ändern.', 'nur_lesen')
  }
  return null
}

/**
 * Laedt den Eintrag. `speicherVon` ist die Person, mit deren Speicherzugang
 * gelesen und geschrieben wird (ADR 0011); das Recht hat die Route geprueft.
 */
export async function ladeEintrag(library: Library, fileId: string, speicherVon: string): Promise<PflegeEintrag> {
  const ort = indexOrtFuer(library)
  if (!(await getMetaByFileId(ort, fileId))) throw new FeldpflegeFehler('Diesen Eintrag gibt es in der Galerie nicht.', 'nicht_gefunden')
  const provider = await getServerProvider(speicherVon, library.id)
  const { datei, text } = await ladeDatei(provider, fileId)
  pruefeKopf(text)
  const twin = waehleTwin((await getShadowTwinsBySourceIds({ libraryId: library.id, sourceIds: [fileId] })).get(fileId))
  return {
    ort, provider, datei, version: datei.metadata.version, text, twin,
    meta: parseFrontmatter(text).meta,
    twinMeta: twin ? parseFrontmatter(twin.artefakt.record.markdown).meta : {},
  }
}

/** Aktueller Wert; `null`, wenn dort kein einfacher Text steht. */
export function aktuellerWert(eintrag: PflegeEintrag, key: string): string | null {
  const ausDatei = alsText(eintrag.meta, key)
  if (ausDatei !== undefined) return ausDatei
  const ausTwin = alsText(eintrag.twinMeta, key)
  return ausTwin === undefined ? '' : ausTwin
}

/** Auswahllisten je Feld. */
export async function ladeOptionen(ort: IndexOrt, felder: PflegbaresFeld[]): Promise<Map<string, PflegeOption[]>> {
  const zaehlung = await aggregateFacets(ort, [], felder.map(({ metaKey, type, label }) => ({ metaKey, type, label })))
  return new Map(felder.map((def) => [def.metaKey, baueOptionen(def, (zaehlung[def.metaKey] ?? []).map((z) => String(z.value)))]))
}
