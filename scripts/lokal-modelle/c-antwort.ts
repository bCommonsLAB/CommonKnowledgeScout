/**
 * @fileoverview Beantwortet eine Golden-Set-Frage mit einem lokalen Modell und prueft sie (Test C).
 *
 * @description
 * Wie der Orchestrator im Chunk-Modus, mit drei Unterschieden, die der Bericht nennt:
 * 1. Die Quellen kommen aus der lokalen Suche (ohne Nachbar-Abschnitte und
 *    ohne Kapitel-Boost des Chunk-Retrievers).
 * 2. Statt des Zeichen-Budgets der Antwortlaenge (bis 180.000 Zeichen) gilt
 *    das Kontextfenster des lokalen Modells: Quellen werden in Trefferfolge
 *    aufgenommen, solange Prompt plus Antwort-Reserve hineinpassen.
 * 3. Das Modell bekommt das Antwortschema als strukturierte Ausgabe.
 * Prompt (`buildChatMessages`), Antwortschema, Nummerierung und Pruefung
 * (`pruefeGoldenSetFrage`) sind dieselben Funktionen wie im Golden-Set-Lauf.
 */

import { buildChatMessages } from '@/lib/chat/common/prompt'
import { chatAnswerSchemaJson, chatAnswerZodSchema } from '@/lib/chat/common/structured-schemas'
import { dokumenteNummerieren } from '@/lib/chat/common/zitatmarken'
import { pruefeGoldenSetFrage, type GoldenSetFrageErgebnis } from '@/lib/chat/golden-set/pruefung'
import type { GoldenSetFrage } from '@/lib/chat/golden-set/schema'
import type { AnswerLength } from '@/lib/chat/constants'
import { chatJson, schaetzeToken, type OllamaMessung } from '@/lib/lokal-modelle/ollama-client'
import type { ChatPromptOptionen, StichprobeC } from '@/lib/lokal-modelle/stichprobe'
import type { RetrievedSource } from '@/types/retriever'

export interface AntwortErgebnis {
  status: 'ok' | 'abgeschnitten' | 'kein_json' | 'fehler'
  quellenImPrompt: number
  dokumenteImPrompt: number
  promptTokenGeschaetzt: number
  messung?: OllamaMessung
  ergebnis?: GoldenSetFrageErgebnis
  fehler?: string
}

/** Wie im Orchestrator: zitierte [n] im Text gegen usedReferences abgleichen. */
export function benutzteReferenzen(antwort: string, gemeldet: number[]): number[] {
  const zitiert = [...new Set([...antwort.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])).filter((n) => n > 0))].sort((a, b) => a - b)
  const norm = [...new Set(gemeldet)].sort((a, b) => a - b)
  // Ohne Zitate im Text oder ohne gemeldete Liste gilt die gemeldete Liste (leer = alle Quellen)
  if (zitiert.length === 0 || norm.length === 0) return norm
  const gleich = zitiert.length === norm.length && zitiert.every((v, i) => v === norm[i])
  if (gleich) return norm
  return Math.abs(zitiert.length - norm.length) > 2 ? zitiert : norm
}

/** Quellen in Trefferfolge, solange die geschaetzte Prompt-Laenge ins Fenster passt. */
export function waehleQuellen(args: {
  frage: string
  kandidaten: RetrievedSource[]
  antwortlaenge: AnswerLength
  optionen: ChatPromptOptionen
  kontext: number
  reserve: number
}): { quellen: RetrievedSource[]; token: number } {
  const leer = buildChatMessages(args.frage, [], args.antwortlaenge, args.optionen)
  const grund = schaetzeToken(leer.map((m) => m.content).join('\n'))
  const grenze = args.kontext - args.reserve
  if (grund >= grenze) throw new Error(`Prompt ohne Quellen braucht schon ~${grund} Token — Kontextfenster ${args.kontext} zu klein`)
  const quellen: RetrievedSource[] = []
  let token = grund
  for (const q of args.kandidaten) {
    // ~40 Token fuer Quellen-Kopf (Titel, Facetten, Nummer)
    const dazu = schaetzeToken(q.text) + 40
    if (token + dazu > grenze) break
    quellen.push(q)
    token += dazu
  }
  return { quellen, token }
}

export async function beantworte(args: {
  ollama: string
  modell: string
  frage: GoldenSetFrage
  kandidaten: RetrievedSource[]
  stichprobe: StichprobeC
  antwortlaenge: AnswerLength
  kontext: number
  reserve: number
  temperatur: number
  denken: boolean | undefined
}): Promise<AntwortErgebnis> {
  const optionen = args.stichprobe.chatOptionen as ChatPromptOptionen
  const { quellen, token } = waehleQuellen({ frage: args.frage.frage, kandidaten: args.kandidaten, antwortlaenge: args.antwortlaenge, optionen, kontext: args.kontext, reserve: args.reserve })
  const basis = { quellenImPrompt: quellen.length, dokumenteImPrompt: new Set(quellen.map((q) => q.fileId)).size, promptTokenGeschaetzt: token }
  const nachrichten = buildChatMessages(args.frage.frage, quellen, args.antwortlaenge, { ...optionen, candidatesCount: args.kandidaten.length, usedInPrompt: quellen.length })
  try {
    const antwort = await chatJson(args.ollama, {
      modell: args.modell,
      nachrichten,
      format: JSON.parse(chatAnswerSchemaJson) as Record<string, unknown>,
      kontext: args.kontext,
      temperatur: args.temperatur,
      // Owner-Vorgabe: was laenger als 15 min je Frage braucht, ist fuer den Betrieb wertlos.
      zeitlimitMs: 15 * 60_000,
      denken: args.denken,
    })
    if (antwort.abgeschnitten) return { ...basis, status: 'abgeschnitten', messung: antwort.messung }
    let roh: unknown
    try {
      roh = JSON.parse(antwort.inhalt)
    } catch {
      return { ...basis, status: 'kein_json', messung: antwort.messung, fehler: antwort.inhalt.slice(0, 400) }
    }
    const daten = chatAnswerZodSchema.safeParse(roh)
    if (!daten.success) return { ...basis, status: 'kein_json', messung: antwort.messung, fehler: daten.error.issues.map((i) => i.message).join('; ') }
    const gruppen = dokumenteNummerieren(quellen)
    const ergebnis = pruefeGoldenSetFrage({
      frage: args.frage,
      kennungFeld: args.stichprobe.set.kennungFeld,
      kennungZuFileId: new Map(Object.entries(args.stichprobe.kennungZuFileId)),
      antwort: daten.data.answer,
      gruppen,
      benutzt: benutzteReferenzen(daten.data.answer, daten.data.usedReferences),
      facetDefs: args.stichprobe.facetDefs as Parameters<typeof pruefeGoldenSetFrage>[0]['facetDefs'],
    })
    return { ...basis, status: 'ok', messung: antwort.messung, ergebnis }
  } catch (err) {
    return { ...basis, status: 'fehler', fehler: err instanceof Error ? err.message : String(err) }
  }
}
