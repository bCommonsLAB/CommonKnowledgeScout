/**
 * @fileoverview `fulltext_status` im Frontmatter der Datei selbst (Welle Q1,
 * Konzept v6 §15, O-Q9 entschieden 20.12.2026).
 *
 * @description
 * KnowledgeScout setzt beim Erschliessen ueber die Adresse NUR zwei flache
 * Felder in der Datei mit `original_url`:
 * - `fulltext_status`: `requested` → `done` | `failed`
 * - `fulltext_error`: nur bei `failed`, der Grund als einzeiliger Text;
 *   bei `requested` und `done` wird die Zeile entfernt.
 *
 * Body und alle anderen Frontmatter-Zeilen bleiben Byte fuer Byte. Darum
 * laeuft das Setzen ueber die Zeilen-Chirurgie `setzeFrontmatterFelder`
 * (mit Rueckprobe gegen den echten Parser), nicht ueber den Single-Serializer,
 * der das ganze Frontmatter neu schreiben und jeden String quoten wuerde
 * (`frontmatter-single-serializer` §1 gilt fuer maschinen-eigene Dateien;
 * die Datei hier hat ein Agent angelegt).
 *
 * Geschrieben wird mit Versionsbedingung (`updateFile` + `ifVersion`), nie
 * per delete+upload; aendert sich nichts, wird nichts geschrieben.
 *
 * @module volltext
 */

import { setzeFrontmatterFelder } from '@/lib/mcp/storage/frontmatter-felder'
import type { StorageProvider } from '@/lib/storage/types'
import { supportsVersioning } from '@/lib/storage/types'

export const FULLTEXT_STATUS_FELD = 'fulltext_status'
export const FULLTEXT_ERROR_FELD = 'fulltext_error'

/** Die Werte, die KnowledgeScout setzt (`not-requested` setzt nur der Katalog-Agent). */
export const FULLTEXT_STATUS_WERTE = ['requested', 'done', 'failed'] as const
export type FulltextStatus = (typeof FULLTEXT_STATUS_WERTE)[number]

const GRUND_MAX = 300

/** Macht einen Grund einzeilig und begrenzt ihn; leer ist ein Fehler. */
export function grundAlsZeile(grund: string): string {
  const zeile = grund.replace(/\s+/g, ' ').trim()
  if (zeile === '') throw new Error(`${FULLTEXT_STATUS_FELD}: failed braucht einen Grund`)
  return zeile.length > GRUND_MAX ? `${zeile.slice(0, GRUND_MAX)}…` : zeile
}

/** Entfernt die einzeilige Top-Level-Zeile `fulltext_error:` aus dem Frontmatter-Block. */
function entferneFehlerZeile(markdown: string): string {
  const block = markdown.match(/^---(\r?\n)([\s\S]*?)(\r?\n)---(\r?\n|$)/)
  if (!block) return markdown
  const start = 3 + block[1].length
  const inhalt = block[2]
  const zeile = new RegExp(`^${FULLTEXT_ERROR_FELD}:[^\\r\\n]*(\\r?\\n|$)`, 'm')
  const treffer = inhalt.match(zeile)
  if (!treffer || treffer.index === undefined) return markdown
  const danach = inhalt.slice(treffer.index + treffer[0].length)
  if (/^[ \t]/.test(danach)) {
    throw new Error(`${FULLTEXT_ERROR_FELD} ist mehrzeilig — so schreibt KnowledgeScout es nicht; nichts geaendert`)
  }
  let neu = inhalt.slice(0, treffer.index) + danach
  // Stand die Zeile am Ende des Blocks, bleibt sonst ein Zeilenumbruch zu viel stehen.
  if (danach === '' && treffer[1] === '') neu = neu.replace(/\r?\n$/, '')
  return markdown.slice(0, start) + neu + markdown.slice(start + inhalt.length)
}

/**
 * Setzt den Status im Markdown (rein). `grund` ist bei `failed` Pflicht und
 * sonst verboten — ein Grund an `done` waere ein Widerspruch.
 */
export function setzeVolltextStatus(markdown: string, status: FulltextStatus, grund?: string): string {
  if (!(FULLTEXT_STATUS_WERTE as readonly string[]).includes(status)) {
    throw new Error(`${FULLTEXT_STATUS_FELD} "${String(status)}" ist unbekannt — erlaubt: ${FULLTEXT_STATUS_WERTE.join(', ')}`)
  }
  if (status === 'failed') {
    if (grund === undefined) throw new Error(`${FULLTEXT_STATUS_FELD}: failed braucht einen Grund`)
    return setzeFrontmatterFelder(markdown, { [FULLTEXT_STATUS_FELD]: status, [FULLTEXT_ERROR_FELD]: grundAlsZeile(grund) })
  }
  if (grund !== undefined) throw new Error(`${FULLTEXT_STATUS_FELD}: ein Grund gehoert nur zu failed, nicht zu ${status}`)
  return entferneFehlerZeile(setzeFrontmatterFelder(markdown, { [FULLTEXT_STATUS_FELD]: status }))
}

export interface StatusSchreibErgebnis {
  geschrieben: boolean
  /** Neue Version der Datei, wenn geschrieben wurde. */
  version?: string
}

/**
 * Liest die Datei, setzt den Status und schreibt sie unter Versionsbedingung
 * zurueck. Wirft laut, wenn der Provider nicht versioniert schreiben kann.
 */
export async function schreibeVolltextStatus(args: {
  provider: StorageProvider
  fileId: string
  status: FulltextStatus
  grund?: string
}): Promise<StatusSchreibErgebnis> {
  const { provider, fileId, status, grund } = args
  if (!supportsVersioning(provider)) {
    throw new Error(`Storage-Provider "${provider.name}" kann nicht versioniert schreiben — ${FULLTEXT_STATUS_FELD} nicht gesetzt`)
  }
  const item = await provider.getItemById(fileId)
  const version = item.metadata.version
  if (!version) throw new Error(`Datei ${fileId} (${item.metadata.name}) liefert keine Version — ${FULLTEXT_STATUS_FELD} nicht gesetzt`)
  const vorher = await (await provider.getBinary(fileId)).blob.text()
  const nachher = setzeVolltextStatus(vorher, status, grund)
  if (nachher === vorher) return { geschrieben: false }
  const ergebnis = await provider.updateFile(fileId, new Blob([nachher], { type: 'text/markdown' }), { ifVersion: version })
  return { geschrieben: true, version: ergebnis.version }
}
