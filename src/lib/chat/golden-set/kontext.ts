/**
 * @fileoverview Frage-Kontext einer Library fuer Laeufer und Bruecke (Welle F).
 *
 * @description
 * Was der Golden-Set-Laeufer (`scripts/golden-set-run.ts`) und die
 * Bruecken-Werkzeuge `frage_stellen`/`golden_set_fahren` gemeinsam brauchen:
 * Library-Kontext, Facetten, das Modell (`frage-modell.ts`), die aufgeloesten Antwortregeln und
 * der Facetten-Kontext fuer den Cache — einmal gebaut, nicht dreimal.
 * `baseline` nimmt dem Modell Woerterbuch und Antwortregeln (Stand vor
 * m1–m4), die Pruefung behaelt das volle Schema.
 *
 * @module chat/golden-set
 */

import { loadLibraryChatContext, type LibraryChatContext } from '@/lib/chat/loader'
import { parseFacetDefs, type FacetDef } from '@/lib/chat/dynamic-facets'
import { loeseAntwortregelnAuf, waehleAntwortregeln } from '@/lib/chat/antwortregeln'
import type { AntwortregelnEintrag } from '@ks/contracts'
import { facettenKontextFuerCache } from '@/lib/chat/quellen-kontext'
import { waehleFrageModell, type ModellHerkunft } from './frage-modell'
import { getCollectionNameForLibrary } from '@/lib/repositories/vector-repo'
import type { NormalizedChatConfig } from '@/lib/chat/config'

export interface FrageKontext {
  ctx: LibraryChatContext
  /** Der handelnde User — Owner, sonst fehlen Entwuerfe als Quelle. */
  userEmail: string
  libraryKey: string
  /** Volles Schema — fuer Pruefung und Nachpruefung. */
  facetDefs: FacetDef[]
  /** Schema, wie es das Modell sieht (ohne Woerterbuch bei baseline). */
  facetDefsFuerModell: FacetDef[]
  chatConfig: NormalizedChatConfig
  antwortregeln: string | undefined
  facettenKontext: string | undefined
  apiKey: string | undefined
  model: string
  /** Woher `model` kommt: Aufruf, `chat.models.chat` der Library oder Standard-Modell der App. */
  modellHerkunft: ModellHerkunft
  baseline: boolean
}

/**
 * Welcher Regeltext fuer eine Frage ueber die Bruecke gilt (01.12.2026): `baseline` = keiner;
 * `regelsatz` = der benannte Regelsatz der Library, wie `?rules=<name>` der Website (unbekannter Name
 * wirft, kein Rueckfall); sonst `antwortregeln`. `baseline` und `regelsatz` zusammen sind ein Widerspruch.
 */
export function regeltextFuerFrage(
  chat: { antwortregeln?: string; antwortregelnVarianten?: Record<string, AntwortregelnEintrag> },
  wahl: { baseline: boolean; regelsatz?: string },
): string | undefined {
  const regelsatz = wahl.regelsatz?.trim()
  if (wahl.baseline && regelsatz) throw new Error('baseline und regelsatz schliessen sich aus: baseline misst ohne Regeln')
  if (wahl.baseline) return undefined
  return waehleAntwortregeln(chat, regelsatz)
}

export async function baueFrageKontext(args: {
  libraryId: string
  userEmail: string
  baseline: boolean
  /** Weglassen = Chat-Modell der Library (`chat.models.chat`), ohne dieses das Standard-Modell der App. */
  model?: string
  /** Benannter Regelsatz statt `antwortregeln` (wie `?rules=<name>` der Website). */
  regelsatz?: string
}): Promise<FrageKontext> {
  const ctx = await loadLibraryChatContext(args.userEmail, args.libraryId)
  if (!ctx) throw new Error(`Library ${args.libraryId} fuer ${args.userEmail} nicht gefunden`)
  const facetDefs = parseFacetDefs(ctx.library)
  const { model, modellHerkunft } = await waehleFrageModell({ aufruf: args.model, library: ctx.library.config?.chat?.models?.chat })
  const facetDefsFuerModell = args.baseline
    ? facetDefs.map((f) => { const ohne = { ...f }; delete ohne.werte; return ohne })
    : facetDefs
  const chatConfig = { ...ctx.chat, antwortregeln: regeltextFuerFrage(ctx.chat, { baseline: args.baseline, regelsatz: args.regelsatz }) }
  return {
    ctx,
    userEmail: args.userEmail,
    libraryKey: getCollectionNameForLibrary(ctx.library),
    facetDefs,
    facetDefsFuerModell,
    chatConfig,
    antwortregeln: loeseAntwortregelnAuf(chatConfig.antwortregeln, facetDefsFuerModell),
    facettenKontext: facettenKontextFuerCache(facetDefsFuerModell),
    apiKey: ctx.library.config?.publicPublishing?.apiKey,
    model,
    modellHerkunft,
    baseline: args.baseline,
  }
}
