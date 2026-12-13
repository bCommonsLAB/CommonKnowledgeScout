/**
 * @fileoverview Template-Phase: vorgelegte Antwort eines Agenten annehmen statt den Secretary zu rufen.
 *
 * @description
 * Ersetzt in `phase-template.ts` genau zwei Dinge: die Vorbereitung des
 * Buch-Ablaufs und den Aufruf `runTemplateTransform`. Alles danach bleibt
 * derselbe Code. Fehler der Pruefung lassen den Job scheitern — es wird
 * nichts gespeichert, was die Pruefung nicht bestanden hat.
 *
 * @module external-jobs/vorgelegt
 */

import type { RequestContext, TemplateRunResult, Frontmatter } from '@/types/external-jobs'
import type { ExternalJobsRepository } from '@/lib/external-jobs-repository'
import { bufferLog } from '@/lib/external-jobs-log-buffer'
import { FileLogger } from '@/lib/debug/logger'
import { WEICHEN_TEXT } from '@/lib/external-jobs/buch/buch-weiche'
import { weggelassenAttribute } from '@/lib/external-jobs/buch/buch-inhalt'
import type { BuchVorbereitung } from '@/lib/external-jobs/buch/buch-vorbereiten'
import { pruefeVorgelegteAntwort } from './vorgelegt-pruefen'
import { fingerabdruck, leseVorgelegtMarke, leseVorgelegteAntwort, type VorgelegtMarke } from './vorgelegte-antwort'

export interface VorgelegtEingang {
  marke: VorgelegtMarke
  /** Die Antwort, wie sie im Text-Feed ankam (JSON-Text). */
  antwortJson: string
}

export interface AngenommeneAntwort {
  buch: BuchVorbereitung
  tr: TemplateRunResult
}

/**
 * Liest den Eingang aus Job-Marke und Feed. Traegt der Job die Marke, MUSS
 * die Antwort im Feed liegen und zum Fingerabdruck passen — sonst Fehler
 * (kein stilles Ausweichen auf den Secretary).
 */
export function leseVorgelegtEingang(marke: VorgelegtMarke | null, ausFeed: unknown): VorgelegtEingang | null {
  if (!marke) {
    if (ausFeed !== undefined && ausFeed !== null) {
      throw new Error('Der Feed trägt eine vorgelegte Antwort, der Job aber keine Marke "vorgelegt" — abgelehnt.')
    }
    return null
  }
  if (typeof ausFeed !== 'string' || !ausFeed.trim()) {
    throw new Error('Der Job erwartet eine vorgelegte Antwort, der Feed liefert keine. Antwort mit transformation_vorlegen erneut vorlegen.')
  }
  if (fingerabdruck(ausFeed) !== marke.antwortFingerabdruck) {
    throw new Error('Die vorgelegte Antwort im Feed passt nicht zum Fingerabdruck des Auftrags — abgelehnt.')
  }
  return { marke, antwortJson: ausFeed }
}

/**
 * Riegel der Template-Phase fuer JEDEN Einstieg (Callback-Route, Start-Route,
 * Neustart): Traegt der Job die Marke, laeuft die Phase nur mit der
 * vorgelegten Antwort. Die Antwort reist im Feed und liegt nicht am Job —
 * ein neu gestarteter Job hat sie nicht mehr und darf nicht still mit dem
 * Sprachmodell des Servers rechnen.
 */
export function verlangeEingangFuerMarke(parameters: unknown, eingang: VorgelegtEingang | undefined): void {
  if (eingang || !leseVorgelegtMarke(parameters)) return
  throw new Error(
    'Dieser Job nimmt die Antwort eines Agenten an (transformation_vorlegen); die Antwort liegt nicht mehr vor. ' +
    'Er lässt sich nicht neu starten — die Antwort erneut vorlegen.',
  )
}

export async function nimmVorgelegteAntwortAn(a: {
  ctx: RequestContext
  repo: ExternalJobsRepository
  vorlage: string
  transkript: string
  eingang: VorgelegtEingang
}): Promise<AngenommeneAntwort> {
  const jobId = a.ctx.jobId
  const melde = async (name: string, attributes: Record<string, unknown>) => {
    try {
      await a.repo.traceAddEvent(jobId, { spanId: 'template', name, attributes })
    } catch (fehler) {
      FileLogger.warn('vorgelegt', `Trace-Ereignis ${name} nicht geschrieben`, { jobId, error: fehler instanceof Error ? fehler.message : String(fehler) })
    }
  }
  const antwort = leseVorgelegteAntwort(a.eingang.antwortJson)
  const pruefung = pruefeVorgelegteAntwort({ vorlage: a.vorlage, transkript: a.transkript, antwort, kurzAnnehmen: a.eingang.marke.kurzAnnehmen })
  const { weg } = pruefung
  if (weg.weiche) {
    await melde('buch_ablauf_entscheidung', { ...weg.weiche, vorgelegt: true })
    bufferLog(jobId, { phase: 'buch_ablauf_entscheidung', message: `${WEICHEN_TEXT[weg.weiche.grund]} (${weg.weiche.zeichen} Zeichen, Fenster ${weg.fensterZeichen})` })
  }
  if (pruefung.fehler.length > 0 || !pruefung.felder) {
    await melde('vorgelegt_abgelehnt', { modell: a.eingang.marke.modell, fehler: pruefung.fehler.slice(0, 50) })
    throw new Error(`Vorgelegte Antwort abgelehnt: ${pruefung.fehler.join(' | ')}`)
  }
  await melde('vorgelegt_angenommen', {
    modell: a.eingang.marke.modell,
    felder: Object.keys(pruefung.felder).length,
    buch: !!pruefung.buch,
    kapitel: pruefung.buch?.chapters.length ?? 0,
    hinweise: pruefung.hinweise,
  })
  bufferLog(jobId, {
    phase: 'vorgelegt',
    message: `Antwort eines Agenten (${a.eingang.marke.modell}) angenommen — kein Aufruf des Secretary${pruefung.buch ? `; Buch: ${pruefung.buch.chapters.length} Kapitel, ${pruefung.buch.befunde.length} Befunde` : ''}`,
  })
  if (pruefung.buch && pruefung.buch.befunde.length > 0) {
    await melde('buch_befunde', { anzahl: pruefung.buch.befunde.length, befunde: pruefung.buch.befunde.slice(0, 100) })
  }
  if (pruefung.buch && pruefung.buch.weggelassen.length > 0) {
    await melde('buch_ohne_inhalt', weggelassenAttribute(pruefung.buch.weggelassen))
  }
  const buch: BuchVorbereitung = pruefung.buch
    ? { an: true, buchVorlage: true, ergebnis: pruefung.buch, vorlage: weg.vorlage, eingabe: pruefung.buch.eingabeGanzes }
    : { an: false, buchVorlage: weg.buchVorlage }
  return { buch, tr: { meta: pruefung.felder as Frontmatter, llmModel: a.eingang.marke.modell } }
}
