/**
 * @fileoverview Test A, Schritt 1: Stichprobe fuer die Template-Transformation aus MongoDB ziehen.
 *
 * @description
 * Waehlt Quellen einer Library, die ein Transkript UND eine Transformation mit
 * der genannten Vorlage haben, und schreibt je Quelle Text, CONTEXT-Block und
 * das gespeicherte Ergebnis des Secretary Service (Referenz) in eine Datei.
 * Liest nur, schreibt nichts in MongoDB. Die Datei enthaelt Inhalte der
 * Library: Ausgabe in den gitignorierten Ordner `lokal-modelle-laeufe/`.
 *
 * @usage
 *   pnpm tsx scripts/lokal-modelle/a-stichprobe.ts --libraryId=<id> --userEmail=<owner> \
 *     --vorlage=<name> [--sprache=de] [--anzahl=5 | --quellen=<sourceId,...>] [--out=lokal-modelle-laeufe]
 *
 *   Ohne `--quellen` zieht der Export `--anzahl` zufaellige Quellen.
 */

import * as dotenv from 'dotenv'
dotenv.config()

import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { closeDatabaseConnection } from '@/lib/mongodb-service'
import { LibraryService } from '@/lib/services/library-service'
import { getShadowTwinCollection, readTranscriptRecord, type ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import { parseFrontmatter } from '@/lib/markdown/frontmatter'
import { parseStichprobeA, type StichprobeA } from '@/lib/lokal-modelle/stichprobe'
import { arg, ausgabeOrdner, pflichtArg, zahlArg, zeitstempel } from './argumente'
import { ladeVorlageFuerModell } from './vorlage-laden'

/** Wortlaut wie in phase-template.ts (E1), damit der CONTEXT-Block gleich ist. */
const KNOWN_NAMES_HINT =
  'Verbindliche Schreibweisen dieser Library: Namen in authors/participants/tags EXAKT aus ' +
  'dieser Liste uebernehmen und erkennbare Hoerfehler dagegen korrigieren; Namen ohne ' +
  'Listen-Treffer unveraendert lassen.'

async function main(): Promise<void> {
  const libraryId = pflichtArg('libraryId')
  const userEmail = pflichtArg('userEmail')
  const sprache = arg('sprache') ?? 'de'
  const anzahl = zahlArg('anzahl', 5)
  const quellen = arg('quellen')?.split(',').map((s) => s.trim()).filter(Boolean)

  const library = await LibraryService.getInstance().getLibrary(userEmail, libraryId)
  if (!library) throw new Error(`Library ${libraryId} fuer ${userEmail} nicht gefunden`)
  const vorlage = await ladeVorlageFuerModell(pflichtArg('vorlage'), libraryId, userEmail)
  if (vorlage.name.includes('.')) throw new Error(`Vorlagenname „${vorlage.name}" enthaelt einen Punkt — als MongoDB-Pfad nicht abfragbar`)

  const pfad = `artifacts.transformation.${vorlage.name}.${sprache}`
  const match: Record<string, unknown> = { [`${pfad}.markdown`]: { $exists: true }, 'artifacts.transcript': { $exists: true } }
  if (quellen) match.sourceId = { $in: quellen }
  const col = await getShadowTwinCollection(libraryId)
  const docs = (await col
    .aggregate([{ $match: match }, ...(quellen ? [] : [{ $sample: { size: anzahl } }])])
    .toArray()) as ShadowTwinDocument[]
  if (docs.length === 0) throw new Error(`Keine Quelle mit Transkript und Transformation „${vorlage.name}" (${sprache}) gefunden`)
  if (quellen && docs.length < quellen.length) {
    const da = new Set(docs.map((d) => d.sourceId))
    throw new Error(`Ohne Transkript oder Transformation: ${quellen.filter((q) => !da.has(q)).join(', ')}`)
  }

  const knownNames = library.config?.extractionKnownNames ?? []
  const faelle: StichprobeA['faelle'] = []
  for (const doc of docs) {
    const transkript = readTranscriptRecord(doc)
    const transformation = doc.artifacts.transformation?.[vorlage.name]?.[sprache]
    if (!transkript || !transformation) throw new Error(`Quelle ${doc.sourceId}: Artefakt verschwunden zwischen Suche und Lesen`)
    const text = parseFrontmatter(transkript.markdown).body.trim()
    if (!text) {
      console.warn(`[a-stichprobe] ${doc.sourceName}: Transkript ohne Text, ausgelassen`)
      continue
    }
    const referenz = transformation.frontmatter ?? parseFrontmatter(transformation.markdown).meta
    const kontext: Record<string, unknown> = { fileName: doc.sourceName }
    const endung = /\.([a-zA-Z0-9]+)$/.exec(doc.sourceName)
    if (endung) kontext.fileExtension = endung[1].toLowerCase()
    if (knownNames.length > 0) {
      kontext.knownNames = knownNames
      kontext.knownNamesHint = KNOWN_NAMES_HINT
    }
    const referenzModell = typeof referenz.llm_model === 'string' ? referenz.llm_model : undefined
    faelle.push({ sourceId: doc.sourceId, sourceName: doc.sourceName, text, kontext, referenz, ...(referenzModell ? { referenzModell } : {}) })
  }

  const stichprobe = parseStichprobeA({ art: 'A', erstellt: new Date().toISOString(), libraryId, sprache, vorlage, faelle })
  const ordner = ausgabeOrdner()
  await mkdir(ordner, { recursive: true })
  const datei = path.join(ordner, `a-stichprobe-${zeitstempel()}.json`)
  await writeFile(datei, JSON.stringify(stichprobe, null, 2), 'utf8')
  const zeichen = faelle.map((f) => f.text.length)
  console.log(`[a-stichprobe] ${faelle.length} Quellen, Vorlage ${vorlage.name}, Textlaenge ${Math.min(...zeichen)}–${Math.max(...zeichen)} Zeichen`)
  console.log(`[a-stichprobe] geschrieben: ${datei}`)
}

main()
  .catch((err) => {
    console.error('[a-stichprobe] Fehler:', err instanceof Error ? err.message : err)
    process.exitCode = 1
  })
  .finally(() => closeDatabaseConnection())
