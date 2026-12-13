/**
 * @fileoverview Einstieg der Template-Phase in den Buch-Ablauf.
 *
 * @description
 * Haelt den Eingriff in `phase-template.ts` klein: liest den Schalter
 * `chapters_from_source` der Vorlage, laesst bei `true` die Weiche
 * (buch-weiche.ts) entscheiden, fuehrt gegebenenfalls den Buch-Ablauf aus
 * und liefert Vorlage und Eingabe fuer den Aufruf mit der Library-Vorlage.
 * Ohne Schalter oder bei negativer Weiche bleibt alles beim bisherigen
 * Ein-Aufruf-Weg.
 *
 * @module external-jobs/buch
 */

import type { RequestContext, TemplateRunArgs } from '@/types/external-jobs'
import type { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { bufferLog } from '@/lib/external-jobs-log-buffer'
import { FileLogger } from '@/lib/debug/logger'
import { extractFixedFieldsFromTemplate } from '@/lib/external-jobs/phase-template/extract-meta'
import { buchAblaufAn, fensterZeichenAusVorlage } from './buch-antworten'
import { STANDARD_FENSTER_ZEICHEN } from './buch-fenster'
import { fuehreBuchAblaufAus, type BuchErgebnis } from './buch-ablauf'
import { vorlageFuerGanzes } from './buch-ganzes'
import { entscheideBuchAblauf, WEICHEN_TEXT } from './buch-weiche'

export interface BuchVorbereitungArgs {
  ctx: RequestContext
  repo: ExternalJobsRepository
  vorlage: string
  transkript: string
  lang: string
  llmModel?: string
  secretaryUrlConfig?: TemplateRunArgs['secretaryUrlConfig']
  /** Quelldatei-Kontext; die Medienliste wird fuer die Zwischenschritte entfernt. */
  kontext: Record<string, unknown>
}

/**
 * `buchVorlage`: Die Vorlage traegt `chapters_from_source: true` — auch wenn die
 * Weiche den Ein-Aufruf-Weg waehlt. Dann gelten die Cover-Regeln des Buchs
 * trotzdem (ein Bild aus dem Text ist kein Umschlag; Befund 13.12.2026).
 */
export type BuchVorbereitung =
  | { an: false; buchVorlage: boolean }
  | { an: true; buchVorlage: true; ergebnis: BuchErgebnis; vorlage: string; eingabe: string }

export async function bereiteBuchAufrufVor(a: BuchVorbereitungArgs): Promise<BuchVorbereitung> {
  const feste = extractFixedFieldsFromTemplate(a.vorlage)
  if (!buchAblaufAn(feste)) return { an: false, buchVorlage: false }
  const fensterZeichen = fensterZeichenAusVorlage(feste) ?? STANDARD_FENSTER_ZEICHEN
  const jobId = a.ctx.jobId
  const melde = async (name: string, attribute: Record<string, unknown>) => {
    try {
      await a.repo.traceAddEvent(jobId, { spanId: 'template', name, attributes: attribute })
    } catch (fehler) {
      FileLogger.warn('buch-ablauf', `Trace-Ereignis ${name} nicht geschrieben`, { jobId, error: fehler instanceof Error ? fehler.message : String(fehler) })
    }
  }
  const weiche = entscheideBuchAblauf(a.transkript, fensterZeichen)
  await melde('buch_ablauf_entscheidung', { ...weiche, fensterAusVorlage: fensterZeichenAusVorlage(feste) !== null })
  bufferLog(jobId, { phase: 'buch_ablauf_entscheidung', message: `${WEICHEN_TEXT[weiche.grund]} (${weiche.zeichen} Zeichen, Fenster ${fensterZeichen})` })
  if (!weiche.buchAblauf) return { an: false, buchVorlage: true }

  const { availableMedia: _medien, availableMediaTruncated: _gekappt, ...kontext } = a.kontext
  void _medien
  void _gekappt
  bufferLog(jobId, { phase: 'buch_ablauf', message: `Buch-Ablauf: Gerüst aus der Quelle, Fenster zu ${fensterZeichen} Zeichen` })

  const ergebnis = await fuehreBuchAblaufAus(
    { ctx: a.ctx, lang: a.lang, llmModel: a.llmModel, secretaryUrlConfig: a.secretaryUrlConfig, kontext, melde },
    a.transkript,
    fensterZeichen,
  )
  const ganzes = vorlageFuerGanzes(a.vorlage)
  if (ergebnis.befunde.length > 0) {
    await melde('buch_befunde', { anzahl: ergebnis.befunde.length, befunde: ergebnis.befunde.slice(0, 100) })
  }
  bufferLog(jobId, {
    phase: 'buch_ablauf',
    message: `Buch-Ablauf: ${ergebnis.chapters.length} Kapitel, ${ergebnis.aufrufe} Aufrufe vor dem Ganzen, ${ergebnis.befunde.length} Befunde`,
  })
  await melde('buch_ganzes_start', { eingabeZeichen: ergebnis.eingabeGanzes.length, entfernteFelder: ganzes.entfernt })
  return { an: true, buchVorlage: true, ergebnis, vorlage: ganzes.content, eingabe: ergebnis.eingabeGanzes }
}
