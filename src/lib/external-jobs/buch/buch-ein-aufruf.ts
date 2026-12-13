/**
 * @fileoverview Gliederung und Nachkontrolle, wenn eine Buch-Vorlage mit EINEM Aufruf lief.
 *
 * @description
 * Owner 13.12.2026: Die Nachkontrolle hängt an der Kapitelübersicht, nicht
 * an der Zahl der Fenster. Der Buch-Ablauf läuft nur bei Werken, die länger
 * als ein Fenster sind und ein Inhaltsverzeichnis haben (buch-weiche.ts).
 * Passt ein Buch in einen Aufruf oder fehlt ihm das Verzeichnis, liefert das
 * Modell die Kapitel selbst — ohne Gerüst aus der Quelle. Gerade dort ist
 * eine Durchsicht nötig.
 *
 * Für Vorlagen mit `chapters_from_source: true` gilt deshalb auch in diesem
 * Weg, sobald die Antwort `chapters` trägt:
 * - In der Gliederung stehen nur Einträge mit Zusammenfassung; ein Eintrag
 *   mit Unterkapiteln bleibt, solange eines bleibt (dieselbe Regel wie
 *   buch-inhalt.ts). Hat kein einziger eine, bleibt die Liste unverändert —
 *   mit Befund.
 * - Derselbe Prüfaufruf wie im Buch-Ablauf (buch-pruefung.ts) sieht die
 *   Gliederung durch und meldet; er korrigiert nichts.
 *
 * Hat ein Agent die Antwort vorgelegt, ruft der Server kein Modell: Die
 * Regel zur Gliederung gilt, die Durchsicht leistet der Agent
 * (`anweisungen.pruefung` aus `transformation_vorbereiten`).
 *
 * Vorlagen ohne den Schalter sind nicht berührt.
 *
 * @module external-jobs/buch
 */

import type { RequestContext, TemplateRunArgs } from '@/types/external-jobs'
import type { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { bufferLog } from '@/lib/external-jobs-log-buffer'
import { FileLogger } from '@/lib/debug/logger'
import { weggelassenAttribute, type Weggelassen } from './buch-inhalt'
import { pruefeGliederung, type PruefZeile } from './buch-pruefung'

type Kapitel = Record<string, unknown>

export interface GefilterteKapitel {
  /** Kapitel der Gliederung, unverändert bis auf die weggelassenen. */
  behalten: Kapitel[]
  zeilen: PruefZeile[]
  weggelassen: Weggelassen[]
  befunde: string[]
}

function seite(wert: unknown): number | null {
  return typeof wert === 'number' && Number.isInteger(wert) && wert > 0 ? wert : null
}

function zeile(k: Kapitel, order: number): PruefZeile {
  return {
    order,
    title: typeof k.title === 'string' ? k.title.trim() : '',
    level: typeof k.level === 'number' && k.level >= 1 ? Math.round(k.level) : 1,
    author: typeof k.author === 'string' ? k.author.trim() : '',
    startPage: seite(k.startPage),
    endPage: seite(k.endPage),
    summary: typeof k.summary === 'string' ? k.summary.trim() : '',
  }
}

/** Nur Kapitel mit Zusammenfassung; ein Kapitel mit Unterkapiteln bleibt, solange eines bleibt. Reine Funktion. */
export function kapitelMitInhalt(chapters: Kapitel[]): GefilterteKapitel {
  const alle = chapters.map((k, i) => zeile(k, i + 1))
  const bleibt = alle.map((z) => z.summary.length > 0)
  if (!bleibt.some(Boolean)) {
    return { behalten: chapters, zeilen: alle, weggelassen: [], befunde: ['Kein Kapitel der Antwort hat eine Zusammenfassung; die Gliederung bleibt unverändert.'] }
  }
  for (let i = alle.length - 1; i >= 0; i--) {
    if (bleibt[i]) continue
    for (let j = i + 1; j < alle.length && alle[j].level > alle[i].level; j++) if (bleibt[j]) bleibt[i] = true
  }
  const weggelassen: Weggelassen[] = alle.filter((_, i) => !bleibt[i]).map((z) => ({
    order: z.order, title: z.title, level: z.level, startPage: z.startPage, endPage: z.endPage, grund: 'ohne_zusammenfassung',
  }))
  const befunde = alle.filter((z, i) => bleibt[i] && !z.summary)
    .map((z) => `„${z.title}": ohne Zusammenfassung; steht in der Gliederung, weil Unterkapitel Inhalt haben.`)
  return { behalten: chapters.filter((_, i) => bleibt[i]), zeilen: alle.filter((_, i) => bleibt[i]), weggelassen, befunde }
}

export interface EinAufrufArgs {
  ctx: RequestContext
  repo: ExternalJobsRepository
  lang: string
  llmModel?: string
  secretaryUrlConfig?: TemplateRunArgs['secretaryUrlConfig']
  kontext: Record<string, unknown>
  /** false: Antwort eines Agenten — der Server ruft kein Modell, die Durchsicht entfällt hier. */
  mitModell: boolean
}

/**
 * Wendet Gliederungsregel und Nachkontrolle auf die `chapters` der Antwort
 * an. Ohne Kapitelübersicht (kein Array oder leer) bleibt `meta` unberührt.
 */
export async function pruefeKapitelEinAufruf(a: EinAufrufArgs, meta: Record<string, unknown>): Promise<Record<string, unknown>> {
  const roh = meta.chapters
  if (!Array.isArray(roh) || roh.length === 0) return meta
  const chapters = roh.filter((k): k is Kapitel => k !== null && typeof k === 'object' && !Array.isArray(k))
  const jobId = a.ctx.jobId
  const melde = async (name: string, attribute: Record<string, unknown>) => {
    try {
      await a.repo.traceAddEvent(jobId, { spanId: 'template', name, attributes: attribute })
    } catch (fehler) {
      FileLogger.warn('buch-ein-aufruf', `Trace-Ereignis ${name} nicht geschrieben`, { jobId, error: fehler instanceof Error ? fehler.message : String(fehler) })
    }
  }
  const g = kapitelMitInhalt(chapters)
  const befunde = [...g.befunde]
  if (chapters.length !== roh.length) befunde.push(`${roh.length - chapters.length} Eintrag/Einträge in chapters sind keine Objekte und wurden verworfen.`)
  if (g.weggelassen.length > 0) await melde('buch_ohne_inhalt', weggelassenAttribute(g.weggelassen))
  if (a.mitModell) {
    const { availableMedia: _medien, availableMediaTruncated: _gekappt, ...kontext } = a.kontext
    void _medien
    void _gekappt
    const pruefung = await pruefeGliederung(
      { ctx: a.ctx, lang: a.lang, llmModel: a.llmModel, secretaryUrlConfig: a.secretaryUrlConfig, kontext, melde }, g.zeilen, g.weggelassen,
    )
    befunde.push(...pruefung.befunde)
    if (pruefung.fehler) befunde.push(`Prüfschritt nicht gelaufen: ${pruefung.fehler}`)
    await melde('buch_pruefung', { weg: 'ein_aufruf', geprueft: pruefung.geprueft, anzahl: pruefung.auffaelligkeiten.length, auffaelligkeiten: pruefung.auffaelligkeiten, fehler: pruefung.fehler })
  }
  if (befunde.length > 0) await melde('buch_befunde', { anzahl: befunde.length, befunde: befunde.slice(0, 100) })
  bufferLog(jobId, {
    phase: 'buch_ein_aufruf',
    message: `Buch-Vorlage, ein Aufruf: ${g.behalten.length} von ${roh.length} Kapiteln in der Gliederung${a.mitModell ? ', Gliederung durchgesehen' : ''}, ${befunde.length} Befunde`,
  })
  return { ...meta, chapters: g.behalten }
}
