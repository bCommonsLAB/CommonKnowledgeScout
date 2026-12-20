/**
 * @fileoverview PDF-Anhaenge einer Sammeldatei aus ihren Quellen rechnen und
 * Markdown-Links auf die veroeffentlichte Adresse umschreiben (Welle J4).
 *
 * @description
 * Fehlt `attachments_url` im Frontmatter, listet der Ingest alle PDF-Quellen
 * der Sammeldatei (`compositeSources`) in der Reihenfolge Folien, weitere
 * Unterlagen, Einladung/Flyer. Die Eintraege sind zunaechst die Dateinamen
 * der Quellen; `attachments_names` traegt dieselben Namen als Anzeigename.
 * Die Blob-Veroeffentlichung uebernimmt der bestehende STUFE-2-Schritt des
 * Ingests (`uploadPdfToScope`), der hier ueber `sourceId` statt ueber eine
 * Namenssuche im Ordner an die Datei kommt — eine Streaming-URL kaeme nicht
 * in Frage, weil sie Anmeldung verlangt und die Galerie oeffentlich ist.
 *
 * Ist das Dokument selbst ein PDF (Buch, Bericht; Owner 12.12.2026), steht das
 * Original als erster Anhang — vorher blieb der eigene Twin draussen und ein
 * Buch hatte gar keinen Anhang („keine PDF-Quelle").
 *
 * Markdown-Links im Body, die auf den Dateinamen zeigen (`[Flyer](Einladung.pdf)`),
 * werden auf dieselbe Adresse umgeschrieben; alles andere bleibt unangetastet.
 *
 * @module ingestion
 */

import { istFlyer, istPdf, seitenbilder, type QuellenTwin } from '@/lib/ingestion/quellen-fragmente'

export interface AnhangQuelle {
  sourceId: string
  name: string
}

export type AnhangReihenfolge = 'slides_first' | 'source_files' | 'none'

const ERLAUBTE_REIHENFOLGEN: ReadonlySet<string> = new Set<AnhangReihenfolge>(['slides_first', 'source_files', 'none'])

/**
 * Schalter `attachments_order` im Frontmatter: `slides_first` (Vorgabe: Folien zuerst,
 * Flyer zuletzt — richtig fuer einen Vortrag), `source_files` (Reihenfolge der
 * Sammeldatei — richtig fuer viele gleichrangige PDFs) oder `none` (keine Anhaenge
 * aus den Quellen, nichts in die Medienablage — fuer Libraries, die ihre Originale
 * nicht speichern duerfen; `attachments_url` traegt dann die Original-Adressen).
 * Ein anderer Wert ist ein Fehler.
 */
export function anhangReihenfolge(meta: Record<string, unknown>): AnhangReihenfolge {
  const wert = meta['attachments_order']
  if (wert === undefined || wert === null || wert === '') return 'slides_first'
  if (typeof wert === 'string' && ERLAUBTE_REIHENFOLGEN.has(wert)) return wert as AnhangReihenfolge
  throw new Error(`attachments_order: "${String(wert)}" ist unbekannt — erlaubt: slides_first, source_files, none`)
}

/** `attachments_order: none` — eine Pruefung fuer Vorlage und Ingest (`externe-anhang-adresse.ts`). */
export { originaleAbgeschaltet } from '@/lib/templates/externe-anhang-adresse'

export interface AnhaengeOhneOriginale {
  /** `attachments_url` nur mit Web-Adressen */
  urls: unknown[]
  /** `attachments_names` passend gekuerzt; undefined, wenn die Namen nicht zuzuordnen waren */
  names: unknown[] | undefined
  /** Gesperrte Eintraege (Dateinamen, Fragment-Pfade) */
  gesperrt: string[]
}

/**
 * Bei `attachments_order: none` traegt `attachments_url` nur Web-Adressen. Ein Dateiname
 * (`Bericht.pdf`) oder Fragment-Pfad wuerde sonst im Ingest in die Medienablage gehoben —
 * er wird gesperrt und gemeldet. `attachments_names` wird an denselben Stellen gekuerzt;
 * sind beide Listen nicht gleich lang, faellt sie weg (die Ansicht beschriftet dann aus
 * der Adresse), statt Namen falschen Adressen zuzuordnen.
 */
export function anhaengeOhneOriginale(urls: unknown, names: unknown): AnhaengeOhneOriginale {
  const liste: unknown[] = Array.isArray(urls) ? urls : typeof urls === 'string' && urls.trim() !== '' ? [urls] : []
  const behalten = liste.map((u) => typeof u === 'string' && /^https?:\/\//i.test(u.trim()))
  const gesperrt = liste.filter((u, i) => !behalten[i]).map((u) => (typeof u === 'string' ? u : JSON.stringify(u)))
  const neueUrls = liste.filter((_u, i) => behalten[i])
  if (!Array.isArray(names)) return { urls: neueUrls, names: undefined, gesperrt }
  if (names.length !== liste.length) return { urls: neueUrls, names: gesperrt.length > 0 ? undefined : names, gesperrt }
  return { urls: neueUrls, names: names.filter((_n, i) => behalten[i]), gesperrt }
}

/** `_source_files` aus dem Frontmatter als Namensliste (Liste oder JSON-Text); wirft, wenn sie fehlt. */
export function quelldateienAusMeta(meta: Record<string, unknown>): string[] {
  let roh: unknown = meta['_source_files']
  if (typeof roh === 'string' && roh.trim().startsWith('[')) {
    try {
      roh = JSON.parse(roh)
    } catch {
      throw new Error('attachments_order: source_files — _source_files im Frontmatter ist kein lesbares JSON')
    }
  }
  if (!Array.isArray(roh) || roh.length === 0) throw new Error('attachments_order: source_files — das Frontmatter nennt keine _source_files')
  return roh.filter((n): n is string => typeof n === 'string')
}

/**
 * PDF-Anhaenge in Anzeige-Reihenfolge: das Dokument selbst, wenn es ein PDF ist, dann die
 * PDF-Quellen der Sammeldatei. Vorgabe fuer die Quellen: Folien (meiste Seitenbilder), Unterlagen, Flyer zuletzt.
 * Mit `quelldateien`: in der Reihenfolge der Sammeldatei; eine PDF-Quelle, die dort nicht steht, kommt ans Ende.
 */
export function anhaengeAusQuellen(quellen: QuellenTwin[], quelldateien?: ReadonlyArray<string>): AnhangQuelle[] {
  const original = quellen
    .filter((q) => q.eigener && istPdf(q) && q.sourceName.trim() !== '')
    .map((q) => ({ sourceId: q.sourceId, name: q.sourceName }))
  return [...original, ...anhaengeDerQuellen(quellen, quelldateien)]
}

function anhaengeDerQuellen(quellen: QuellenTwin[], quelldateien?: ReadonlyArray<string>): AnhangQuelle[] {
  const pdfs = quellen.filter((q) => !q.eigener && istPdf(q) && q.sourceName.trim() !== '')
  if (quelldateien) {
    const platz = (q: QuellenTwin): number => {
      const i = quelldateien.findIndex((n) => n.toLowerCase() === q.sourceName.toLowerCase())
      return i === -1 ? Number.MAX_SAFE_INTEGER : i
    }
    return pdfs.map((q, i) => ({ q, i })).sort((a, b) => platz(a.q) - platz(b.q) || a.i - b.i).map(({ q }) => ({ sourceId: q.sourceId, name: q.sourceName }))
  }
  const ohneFlyer = pdfs.filter((q) => !istFlyer(q))
  const flyer = pdfs.filter((q) => istFlyer(q))
  // Die geordnete Liste hat PDFs schon nach Seitenbildern sortiert; hier nur
  // Flyer ans Ende. Ein PDF ohne Seitenbilder (Extraktion fehlt) bleibt dabei —
  // der Anhang ist die Datei, nicht ihre Bilder.
  const folienZuerst = [...ohneFlyer].sort((a, b) => seitenbilder(b) - seitenbilder(a))
  return [...folienZuerst, ...flyer].map((q) => ({ sourceId: q.sourceId, name: q.sourceName }))
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Ersetzt in Markdown-Links das Ziel `name` (auch `./name` oder URL-kodiert)
 * durch `url`. Liefert den neuen Text und die Zahl der Ersetzungen.
 */
export function ersetzePdfLinks(markdown: string, adressen: ReadonlyMap<string, string>): { markdown: string; ersetzt: number } {
  let ersetzt = 0
  let out = markdown
  for (const [name, url] of adressen) {
    if (!name || !url || !/^https?:\/\//i.test(url)) continue
    const ziele = [...new Set([name, encodeURI(name), name.replace(/ /g, '%20')])].map(escapeRegExp).join('|')
    const re = new RegExp(`(\\]\\()(?:\\./)?(?:${ziele})(\\s*(?:"[^"]*")?\\))`, 'g')
    out = out.replace(re, (_m, vor: string, nach: string) => { ersetzt += 1; return `${vor}${url}${nach}` })
  }
  return { markdown: out, ersetzt }
}
