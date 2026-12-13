/**
 * @fileoverview Modellaufrufe des Buch-Ablaufs (Gerüst, Fenster, Teile).
 *
 * @description
 * Alle Aufrufe gehen ueber `runTemplateTransform` — derselbe Weg wie die
 * normale Transformation: gleiche Korrelation (Library, Job, Quelle), damit
 * Tokens und Kosten in `erschliessung_verbrauch_lesen` beim Job stehen.
 *
 * Listenaufrufe (Fenster, Teile) werden geprueft: Fehlt eine
 * Zusammenfassung oder ist sie kuerzer als vier Saetze, folgt EIN gezielter
 * Nachfrage-Aufruf nur fuer diese Eintraege. Was danach fehlt, ist ein
 * Befund im Job — nie still. Meldet der Fenster-Aufruf einen Eintrag als
 * „ohne Inhalt" (reine Liste), gibt es dafuer keine Nachfrage und keinen
 * Befund; der Eintrag steht in `ohneInhalt`.
 *
 * @module external-jobs/buch
 */

import type { RequestContext, TemplateRunArgs } from '@/types/external-jobs'
import { runTemplateTransform } from '@/lib/external-jobs/template-run'
import { fehlertextOhneStructuredData } from '@/lib/external-jobs/template-fehlertext'
import { leseKapitelListe } from './buch-antworten'
import { packe } from './buch-fenster'
import { MIN_SAETZE, zaehleSaetze } from './buch-seiten'
import type { Zusammenfassung } from './buch-eingaben'

/** Gleichzeitige Aufrufe je Schritt. */
export const BUCH_PARALLEL = 3

export { MIN_SAETZE }

export interface BuchRahmen {
  ctx: RequestContext
  lang: string
  llmModel?: string
  secretaryUrlConfig?: TemplateRunArgs['secretaryUrlConfig']
  /** Quelldatei-Kontext fuer den Transformer (ohne Medienliste). */
  kontext: Record<string, unknown>
  /** Meldet einen Fortschritt (Trace-Ereignis; haelt den Job frisch). */
  melde: (name: string, attribute: Record<string, unknown>) => Promise<void>
}

export interface ListenEintrag {
  schluessel: string
  text: string
}

export interface ListenErgebnis {
  ergebnisse: Map<string, Zusammenfassung>
  /** Schluessel, die das Modell als „ohne Inhalt" gemeldet hat; nur mit `ohneInhaltErlaubt`. */
  ohneInhalt: Set<string>
  befunde: string[]
  aufrufe: number
}

/** Ein Aufruf mit einer Vorlage; wirft mit der Ursache, wenn keine strukturierte Antwort kommt. */
export async function rufeVorlage(r: BuchRahmen, vorlage: string, text: string): Promise<Record<string, unknown>> {
  const tr = await runTemplateTransform({
    ctx: r.ctx,
    extractedText: text,
    templateContent: vorlage,
    targetLanguage: r.lang,
    llmModel: r.llmModel,
    context: r.kontext,
    secretaryUrlConfig: r.secretaryUrlConfig,
  })
  if (!tr.meta) throw new Error(fehlertextOhneStructuredData(tr))
  return tr.meta as Record<string, unknown>
}

/** Fuehrt fn fuer alle Elemente aus, hoechstens `grenze` gleichzeitig; Reihenfolge der Ergebnisse bleibt. */
export async function parallel<T, R>(elemente: T[], grenze: number, fn: (t: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(elemente.length)
  let naechster = 0
  const arbeiter = Array.from({ length: Math.min(grenze, elemente.length) }, async () => {
    while (naechster < elemente.length) {
      const i = naechster++
      out[i] = await fn(elemente[i], i)
    }
  })
  await Promise.all(arbeiter)
  return out
}

function zuKurz(z: Zusammenfassung | undefined): boolean {
  return !z || zaehleSaetze(z.summary) < MIN_SAETZE
}

async function eineRunde(
  r: BuchRahmen, schritt: string, vorlage: string, gruppen: ListenEintrag[][], runde: number,
): Promise<{ ergebnisse: Map<string, Zusammenfassung>; ohneInhalt: Set<string>; befunde: string[] }> {
  const ergebnisse = new Map<string, Zusammenfassung>()
  const ohneInhalt = new Set<string>()
  const befunde: string[] = []
  await parallel(gruppen, BUCH_PARALLEL, async (gruppe, i) => {
    const schluessel = gruppe.map((g) => g.schluessel)
    const text = gruppe.map((g) => g.text).join('\n\n')
    let meta: Record<string, unknown>
    try {
      meta = await rufeVorlage(r, vorlage, text)
    } catch (fehler) {
      // Ein Aufruf von vielen: einmal wiederholen, gemeldet; scheitert auch der, scheitert der Job.
      await r.melde('buch_aufruf_wiederholt', { schritt, runde, nr: i + 1, grund: fehler instanceof Error ? fehler.message : String(fehler) })
      meta = await rufeVorlage(r, vorlage, text)
    }
    const gelesen = leseKapitelListe(meta, schluessel)
    for (const [k, v] of gelesen.ergebnisse) ergebnisse.set(k, v)
    for (const k of gelesen.ohneInhalt) ohneInhalt.add(k)
    befunde.push(...gelesen.befunde)
    await r.melde('buch_aufruf', {
      schritt, runde, nr: i + 1, von: gruppen.length, eintraege: schluessel.length,
      fehlend: gelesen.fehlend.length - gelesen.ohneInhalt.length, ohneInhalt: gelesen.ohneInhalt.length,
    })
  })
  return { ergebnisse, ohneInhalt, befunde }
}

/**
 * Fasst Listeneintraege in gepackten Aufrufen zusammen; danach eine
 * Nachfrage fuer fehlende oder zu kurze Zusammenfassungen. Von zwei
 * Fassungen gilt die mit mehr Saetzen.
 *
 * `ohneInhaltErlaubt`: Der Aufruf darf einen Eintrag als „ohne Inhalt"
 * melden (Fenster-Aufruf am Wortlaut). Bei Teilen gilt das nicht — dort
 * steht die Meldung fuer eine fehlende Zusammenfassung. Eine Zusammenfassung
 * schlaegt die Meldung, in jeder Runde.
 */
export async function fasseListeZusammen(
  r: BuchRahmen, schritt: string, vorlage: string, eintraege: ListenEintrag[], maxZeichen: number, ohneInhaltErlaubt = false,
): Promise<ListenErgebnis> {
  const mitLaenge = eintraege.map((e) => ({ ...e, zeichen: e.text.length }))
  const erste = await eineRunde(r, schritt, vorlage, packe(mitLaenge, maxZeichen), 1)
  const ergebnisse = erste.ergebnisse
  const befunde = [...erste.befunde]
  let aufrufe = packe(mitLaenge, maxZeichen).length
  const ohneInhalt = new Set(ohneInhaltErlaubt ? erste.ohneInhalt : [])
  const nachfragen = mitLaenge.filter((e) => zuKurz(ergebnisse.get(e.schluessel)) && !ohneInhalt.has(e.schluessel))
  if (nachfragen.length > 0) {
    const gruppen = packe(nachfragen, maxZeichen)
    aufrufe += gruppen.length
    const zweite = await eineRunde(r, schritt, vorlage, gruppen, 2)
    befunde.push(...zweite.befunde)
    for (const [k, v] of zweite.ergebnisse) {
      const alt = ergebnisse.get(k)
      if (!alt || zaehleSaetze(v.summary) > zaehleSaetze(alt.summary)) ergebnisse.set(k, v)
    }
    if (ohneInhaltErlaubt) for (const k of zweite.ohneInhalt) if (!ergebnisse.has(k)) ohneInhalt.add(k)
  }
  for (const e of eintraege) {
    const z = ergebnisse.get(e.schluessel)
    if (!z && ohneInhalt.has(e.schluessel)) continue
    if (!z) befunde.push(`${schritt}: keine Zusammenfassung für [${e.schluessel}] nach Nachfrage.`)
    else if (zuKurz(z)) befunde.push(`${schritt}: Zusammenfassung für [${e.schluessel}] hat nur ${zaehleSaetze(z.summary)} Sätze.`)
  }
  return { ergebnisse, ohneInhalt, befunde, aufrufe }
}
