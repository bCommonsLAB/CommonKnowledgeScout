/**
 * @fileoverview Test C, Schritt 1: Abschnitte, Golden-Set und Referenz-Rangfolge einer Library exportieren.
 *
 * @description
 * Schreibt alles, was der Chat-Test braucht, in eine Datei: alle Abschnitte
 * der Library als Quellen (wie der Chunk-Retriever sie liefert), das
 * Golden-Set mit aufgeloesten Kennungen, die Prompt-Einstellungen der Library
 * und — wenn der Secretary erreichbar ist — je Frage die Rangfolge der
 * Dokumente mit dem Einbettungsmodell der Library (Referenz, z. B.
 * voyage-3-large). Fuer die Referenz wird nur die FRAGE ueber den Secretary
 * eingebettet; gesucht wird exakt ueber die gespeicherten Vektoren.
 *
 * Liest nur, schreibt nichts in MongoDB. Die Datei enthaelt Inhalte der
 * Library: Ausgabe in den gitignorierten Ordner `lokal-modelle-laeufe/`.
 *
 * @usage
 *   pnpm tsx scripts/lokal-modelle/c-stichprobe.ts --libraryId=<id> --userEmail=<owner> --set=<golden-set.json> \
 *     [--ohneReferenz] [--out=lokal-modelle-laeufe]
 */

import * as dotenv from 'dotenv'
dotenv.config()

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { closeDatabaseConnection } from '@/lib/mongodb-service'
import { parseGoldenSet, pruefeGoldenSetGegenFacetten } from '@/lib/chat/golden-set/schema'
import { baueFrageKontext } from '@/lib/chat/golden-set/kontext'
import { loeseKennungenAuf } from '@/lib/chat/golden-set/lauf'
import { embedQuestionWithSecretary, getEmbeddingConfig } from '@/lib/chat/rag-embeddings'
import { besteTreffer, normalisiereVektor } from '@/lib/lokal-modelle/vektorsuche'
import { parseStichprobeC } from '@/lib/lokal-modelle/stichprobe'
import { ausgabeOrdner, flag, pflichtArg, zeitstempel } from './argumente'
import { ladeAbschnitte } from './c-abschnitte'

/** So viele Abschnitte der Referenz-Rangfolge werden je Frage gespeichert. */
const RANGFOLGE_TIEFE = 100

async function main(): Promise<void> {
  const libraryId = pflichtArg('libraryId')
  const userEmail = pflichtArg('userEmail')
  const mitReferenz = !flag('ohneReferenz')
  const set = parseGoldenSet(JSON.parse(await readFile(pflichtArg('set'), 'utf8')))

  const kontext = await baueFrageKontext({ libraryId, userEmail, baseline: false })
  const setFehler = pruefeGoldenSetGegenFacetten(set, kontext.facetDefs)
  if (setFehler.length > 0) throw new Error(`Golden-Set passt nicht zum Facetten-Schema:\n${setFehler.join('\n')}`)
  const kennungZuFileId = await loeseKennungenAuf(set, kontext.libraryKey, libraryId)
  const einbettung = getEmbeddingConfig(kontext.ctx)

  const { quellen, vektoren } = await ladeAbschnitte({
    ctx: kontext.ctx,
    userEmail,
    facetDefs: kontext.facetDefs,
    mitVektoren: mitReferenz,
    dimension: einbettung.dimensions,
  })
  console.log(`[c-stichprobe] ${quellen.length} Abschnitte aus ${new Set(quellen.map((q) => q.fileId)).size} Dokumenten`)

  let referenzRangfolge: Record<string, string[]> | undefined
  if (mitReferenz) {
    referenzRangfolge = {}
    for (const frage of set.fragen) {
      const qv = normalisiereVektor(await embedQuestionWithSecretary(frage.frage, kontext.ctx))
      referenzRangfolge[frage.id] = besteTreffer(qv, vektoren, RANGFOLGE_TIEFE).map((t) => quellen[t.index].fileId ?? '')
    }
    console.log(`[c-stichprobe] Referenz-Rangfolge mit ${einbettung.model} fuer ${set.fragen.length} Fragen`)
  }

  const chatConfig = kontext.chatConfig
  const stichprobe = parseStichprobeC({
    art: 'C',
    erstellt: new Date().toISOString(),
    libraryId,
    referenzEinbettung: { modell: einbettung.model, dimension: einbettung.dimensions },
    set,
    kennungZuFileId: Object.fromEntries(kennungZuFileId),
    chatOptionen: {
      targetLanguage: chatConfig.targetLanguage,
      character: chatConfig.character,
      accessPerspective: chatConfig.accessPerspective,
      socialContext: chatConfig.socialContext,
      genderInclusive: chatConfig.genderInclusive,
      antwortregeln: kontext.antwortregeln,
      facetDefs: kontext.facetDefsFuerModell,
    },
    facetDefs: kontext.facetDefs,
    abschnitte: quellen,
    ...(referenzRangfolge ? { referenzRangfolge } : {}),
  })

  const ordner = ausgabeOrdner()
  await mkdir(ordner, { recursive: true })
  const datei = path.join(ordner, `c-stichprobe-${zeitstempel()}.json`)
  await writeFile(datei, JSON.stringify(stichprobe), 'utf8')
  console.log(`[c-stichprobe] geschrieben: ${datei}`)
}

main()
  .catch((err) => {
    console.error('[c-stichprobe] Fehler:', err instanceof Error ? err.message : err)
    process.exitCode = 1
  })
  .finally(() => closeDatabaseConnection())
