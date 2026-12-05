/**
 * @fileoverview Dateiformat der Stichproben fuer die Tests A und C.
 *
 * @description
 * Jeder Test laeuft in zwei Schritten: Ein Export-Skript zieht die Stichprobe
 * aus MongoDB in eine JSON-Datei; das Lauf-Skript faehrt die Modelle nur gegen
 * Ollama. So braucht der eigentliche Test kein Netz, und ein Modellwechsel
 * liest die Datenbank nicht neu. Die Dateien enthalten Inhalte der Library und
 * gehoeren in den gitignorierten Ordner `lokal-modelle-laeufe/`.
 *
 * Die Schemas pruefen beim Einlesen; eine kaputte oder veraltete Datei bricht
 * mit Fehlerliste ab statt halb gelesen zu werden.
 */

import * as z from 'zod'
import { goldenSetSchema } from '@/lib/chat/golden-set/schema'
import type { buildChatMessages } from '@/lib/chat/common/prompt'
import type { RetrievedSource } from '@/types/retriever'

const nichtLeer = z.string().trim().min(1)

export const stichprobeASchema = z.object({
  art: z.literal('A'),
  erstellt: nichtLeer,
  libraryId: nichtLeer,
  sprache: nichtLeer,
  vorlage: z.object({ name: nichtLeer, inhalt: nichtLeer }),
  faelle: z
    .array(
      z.object({
        sourceId: nichtLeer,
        sourceName: z.string(),
        /** Transkript ohne Frontmatter — der Text, den die Transformation bekam. */
        text: nichtLeer,
        /** CONTEXT-Block (Dateiname, bekannte Namen …), wie ihn KnowledgeScout mitschickt. */
        kontext: z.record(z.unknown()),
        /** Ergebnis des Secretary Service (Frontmatter der gespeicherten Transformation). */
        referenz: z.record(z.unknown()),
        /** Modell der Referenz, falls im Frontmatter vermerkt. */
        referenzModell: z.string().optional(),
      }),
    )
    .min(1),
})
export type StichprobeA = z.infer<typeof stichprobeASchema>

const quelleSchema = z
  .object({ id: nichtLeer, text: z.string(), fileId: nichtLeer })
  .passthrough()

export type ChatPromptOptionen = NonNullable<Parameters<typeof buildChatMessages>[3]>

export const stichprobeCSchema = z.object({
  art: z.literal('C'),
  erstellt: nichtLeer,
  libraryId: nichtLeer,
  /** Einbettungsmodell der Library (Referenz, z. B. voyage-3-large). */
  referenzEinbettung: z.object({ modell: nichtLeer, dimension: z.number().int().positive() }),
  set: goldenSetSchema,
  kennungZuFileId: z.record(nichtLeer),
  /** Optionen fuer `buildChatMessages` wie im Orchestrator (Antwortregeln bereits aufgeloest). */
  chatOptionen: z.record(z.unknown()),
  /** Volles Facetten-Schema fuer die Pruefung (`pruefeGoldenSetFrage`). */
  facetDefs: z.array(z.object({ metaKey: nichtLeer }).passthrough()),
  /** Alle Abschnitte (kind: chunk) als Quellen, Facettenwerte aus den Meta-Dokumenten ergaenzt. */
  abschnitte: z.array(quelleSchema).min(1),
  /**
   * Je Frage-ID die fileIds der besten Abschnitte mit dem Referenzmodell, in
   * Rangfolge (exakte Suche ueber die gespeicherten Vektoren). Fehlt, wenn
   * der Export ohne Secretary lief.
   */
  referenzRangfolge: z.record(z.array(nichtLeer)).optional(),
})
export type StichprobeC = z.infer<typeof stichprobeCSchema>

function lesbar(err: z.ZodError): string {
  return err.issues
    .slice(0, 20)
    .map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`)
    .join('\n')
}

export function parseStichprobeA(input: unknown): StichprobeA {
  const r = stichprobeASchema.safeParse(input)
  if (!r.success) throw new Error(`Stichprobe A ungueltig:\n${lesbar(r.error)}`)
  return r.data
}

export function parseStichprobeC(input: unknown): StichprobeC {
  const r = stichprobeCSchema.safeParse(input)
  if (!r.success) throw new Error(`Stichprobe C ungueltig:\n${lesbar(r.error)}`)
  return r.data
}

/** Quellen aus der Datei als RetrievedSource (passthrough-Felder bleiben erhalten). */
export function alsQuellen(abschnitte: StichprobeC['abschnitte']): RetrievedSource[] {
  return abschnitte as unknown as RetrievedSource[]
}
