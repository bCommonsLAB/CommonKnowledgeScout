/**
 * @fileoverview Test A, Schritt 2: Template-Transformation mit lokalen Modellen gegen die Referenz.
 *
 * @description
 * Liest eine Stichprobe aus `a-stichprobe.ts`, baut je Quelle denselben Prompt
 * wie der Secretary Service (`vorlage-prompt.ts`) und schickt ihn an jedes
 * genannte Ollama-Modell. Vergleicht das Ergebnis Feld fuer Feld mit der
 * Referenz und schreibt Bericht (Markdown) und Rohdaten (JSON).
 *
 * Braucht nur Ollama — kein MongoDB, kein Secretary, kein Netz.
 *
 * Zu lange Eingaben werden NICHT geschickt: Schaetzt der Lauf die Eingabe plus
 * Antwort-Reserve ueber dem Kontextfenster, steht die Quelle als „zu lang" im
 * Bericht. Meldet Ollama danach ein volles Fenster (Eingabe gekuerzt oder
 * Antwort abgebrochen), gilt die Antwort als „abgeschnitten" und zaehlt nicht.
 *
 * @usage
 *   pnpm tsx scripts/lokal-modelle/a-lauf.ts --stichprobe=<datei.json> --modelle=qwen3:4b,gemma3:4b \
 *     [--kontext=16384] [--reserve=2048] [--format=schema|json] [--temperatur=0.1] [--denken=an|aus] \
 *     [--ollama=http://localhost:11434] [--out=lokal-modelle-laeufe]
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { chatJson, pruefeModelle, schaetzeToken } from '@/lib/lokal-modelle/ollama-client'
import { baueTransformationsPrompt, schemaAusFeldern } from '@/lib/lokal-modelle/vorlage-prompt'
import { summiere, vergleicheErgebnis } from '@/lib/lokal-modelle/feld-vergleich'
import { parseStichprobeA } from '@/lib/lokal-modelle/stichprobe'
import { arg, ausgabeOrdner, denkenArg, listenArg, ollamaUrl, pflichtArg, zahlArg, zeitstempel } from './argumente'
import { berichtA, type ErgebnisA, type LaufEinstellungenA } from './a-bericht'

function parseJsonObjekt(inhalt: string): Record<string, unknown> | null {
  try {
    const wert: unknown = JSON.parse(inhalt)
    return wert && typeof wert === 'object' && !Array.isArray(wert) ? (wert as Record<string, unknown>) : null
  } catch {
    return null
  }
}

async function main(): Promise<void> {
  const stichprobe = parseStichprobeA(JSON.parse(await readFile(pflichtArg('stichprobe'), 'utf8')))
  const modelle = listenArg('modelle')
  const formatArg = arg('format') ?? 'schema'
  if (formatArg !== 'schema' && formatArg !== 'json') throw new Error(`--format muss schema oder json sein, nicht „${formatArg}"`)
  const einstellungen: LaufEinstellungenA = {
    kontext: zahlArg('kontext', 16384),
    reserve: zahlArg('reserve', 2048),
    format: formatArg,
    temperatur: Number(arg('temperatur') ?? '0.1'),
    ollama: ollamaUrl(),
    denken: denkenArg(),
  }
  if (!Number.isFinite(einstellungen.temperatur)) throw new Error('--temperatur ist keine Zahl')
  await pruefeModelle(einstellungen.ollama, modelle)

  const ergebnisse: ErgebnisA[] = []
  for (const modell of modelle) {
    for (const [i, fall] of stichprobe.faelle.entries()) {
      const kopf = `[a-lauf] ${modell} ${i + 1}/${stichprobe.faelle.length} ${fall.sourceName}`
      const prompt = baueTransformationsPrompt({ vorlage: stichprobe.vorlage.inhalt, text: fall.text, sprache: stichprobe.sprache, kontext: fall.kontext })
      const felder = Object.keys(prompt.felder)
      const geschaetzt = schaetzeToken(prompt.nachrichten.map((n) => n.content).join('\n'))
      const basis = { modell, sourceId: fall.sourceId, sourceName: fall.sourceName, geschaetzteToken: geschaetzt }
      if (geschaetzt + einstellungen.reserve > einstellungen.kontext) {
        console.log(`${kopf}: zu lang (~${geschaetzt} Token)`)
        ergebnisse.push({ ...basis, status: 'zu_lang' })
        continue
      }
      try {
        const antwort = await chatJson(einstellungen.ollama, {
          modell,
          nachrichten: prompt.nachrichten,
          format: einstellungen.format === 'schema' ? schemaAusFeldern(prompt.felder) : 'json',
          kontext: einstellungen.kontext,
          temperatur: einstellungen.temperatur,
          // Owner-Vorgabe: was laenger als 15 min je Quelle braucht, ist fuer den Betrieb wertlos.
          zeitlimitMs: 15 * 60_000,
          denken: einstellungen.denken,
        })
        if (antwort.abgeschnitten) {
          console.log(`${kopf}: abgeschnitten (${antwort.messung.eingabeToken} + ${antwort.messung.ausgabeToken} Token)`)
          ergebnisse.push({ ...basis, status: 'abgeschnitten', messung: antwort.messung })
          continue
        }
        const objekt = parseJsonObjekt(antwort.inhalt)
        if (!objekt) {
          console.log(`${kopf}: kein gueltiges JSON`)
          ergebnisse.push({ ...basis, status: 'kein_json', messung: antwort.messung, rohantwort: antwort.inhalt.slice(0, 2000) })
          continue
        }
        const vergleiche = vergleicheErgebnis(felder, objekt, fall.referenz)
        const summe = summiere(vergleiche)
        console.log(`${kopf}: ${Math.round(antwort.messung.dauerMs / 1000)} s, Abdeckung ${Math.round(summe.abdeckung * 100)} %`)
        ergebnisse.push({ ...basis, status: 'ok', messung: antwort.messung, vergleiche, summe })
      } catch (err) {
        const fehler = err instanceof Error ? err.message : String(err)
        console.log(`${kopf}: Fehler ${fehler}`)
        ergebnisse.push({ ...basis, status: 'fehler', fehler })
      }
    }
  }

  const ordner = ausgabeOrdner()
  await mkdir(ordner, { recursive: true })
  const name = `a-ergebnis-${zeitstempel()}`
  await writeFile(path.join(ordner, `${name}.json`), JSON.stringify({ einstellungen, modelle, ergebnisse }, null, 2), 'utf8')
  await writeFile(path.join(ordner, `${name}.md`), berichtA(stichprobe, modelle, einstellungen, ergebnisse), 'utf8')
  console.log(`[a-lauf] Bericht: ${path.join(ordner, `${name}.md`)}`)
}

main().catch((err) => {
  console.error('[a-lauf] Fehler:', err instanceof Error ? err.message : err)
  process.exitCode = 1
})
