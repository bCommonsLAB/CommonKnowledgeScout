/**
 * Woerterbuecher im Browser: nur die aktive Sprache, erst bei Bedarf geholt
 * (Welle L1, 07.12.2026).
 *
 * Bisher steckten alle fuenf Woerterbuecher (332 KB) im Code, den jede Seite
 * zuerst laedt. Hier liegt jedes in einem eigenen Stueck, das der Browser erst
 * holt, wenn die Sprache gebraucht wird. Deutsch kommt immer mit: 35 Texte gibt
 * es nur auf Deutsch, und `uebersetzeAus` faellt wie bisher darauf zurueck.
 *
 * Wer alle Sprachen sofort braucht (Tests, das Embed-Buendel), traegt sie mit
 * `registriereWoerterbuch` ein — dann wird nichts nachgeladen.
 *
 * Reine Rechnung ohne React: `useTranslation` haengt sich mit
 * `abonniereWoerterbuecher` an.
 */

import { SUPPORTED_LOCALES, type Locale } from './locale'
import { uebersetzeAus } from './uebersetzen'

export type Woerterbuch = Record<string, unknown>

/** Die Rueckfall-Sprache fuer fehlende Schluessel (historisches Verhalten). */
const RUECKFALL: Locale = 'de'

/** Jede Sprache steht ausdruecklich da: ein eigenes Stueck je Datei. */
const LADER: Record<Locale, () => Promise<{ default: Woerterbuch }>> = {
  de: () => import('./translations/de.json'),
  en: () => import('./translations/en.json'),
  it: () => import('./translations/it.json'),
  fr: () => import('./translations/fr.json'),
  es: () => import('./translations/es.json'),
}

const geladen = new Map<Locale, Woerterbuch>()
const laufend = new Map<Locale, Promise<void>>()
const hoerer = new Set<() => void>()
const gemeldet = new Set<Locale>()
let stand = 0
/** Die Sprache, deren Texte zuletzt gezeigt wurden (bleibt stehen, bis die neue da ist). */
let zuletzt: Locale | null = null

function pruefe(locale: Locale): void {
  if (!SUPPORTED_LOCALES.includes(locale)) throw new Error(`Unbekannte Sprache: "${String(locale)}"`)
}

/** Ein Woerterbuch sofort eintragen (Tests, Embed, spaeter der Server-Aufbau der Seite). */
export function registriereWoerterbuch(locale: Locale, woerterbuch: Woerterbuch): void {
  pruefe(locale)
  if (geladen.get(locale) === woerterbuch) return
  geladen.set(locale, woerterbuch)
  stand += 1
  for (const h of hoerer) h()
}

function hole(locale: Locale): Promise<void> {
  if (geladen.has(locale)) return Promise.resolve()
  const schon = laufend.get(locale)
  if (schon) return schon
  const lauf = LADER[locale]().then(
    (modul) => { laufend.delete(locale); registriereWoerterbuch(locale, modul.default) },
    // Ein gescheiterter Abruf darf wiederholt werden; der Fehler geht an den Aufrufer.
    (fehler: unknown) => { laufend.delete(locale); throw fehler },
  )
  laufend.set(locale, lauf)
  return lauf
}

/** Holt das Woerterbuch der Sprache und das deutsche fuer den Rueckfall. Scheitert laut. */
export function ladeWoerterbuch(locale: Locale): Promise<void> {
  pruefe(locale)
  if (locale === RUECKFALL) return hole(locale)
  return Promise.all([hole(locale), hole(RUECKFALL)]).then(() => undefined)
}

/** Sind die Texte der Sprache (samt Rueckfall) da? */
export function woerterbuchGeladen(locale: Locale): boolean {
  return geladen.has(locale) && geladen.has(RUECKFALL)
}

/** Welche Sprachen liegen im Speicher? (Diagnose und Tests.) */
export function geladeneSprachen(): Locale[] {
  return SUPPORTED_LOCALES.filter((l) => geladen.has(l))
}

export function abonniereWoerterbuecher(rueckruf: () => void): () => void {
  hoerer.add(rueckruf)
  return () => { hoerer.delete(rueckruf) }
}

/** Zaehlt mit jedem neuen Woerterbuch hoch: daran merkt `useTranslation`, dass neu zu zeichnen ist. */
export function woerterbuchStand(): number {
  return stand
}

/**
 * Uebersetzt mit dem Woerterbuch der Sprache. Ist es noch unterwegs (Wechsel der
 * Sprache zur Laufzeit), bleiben die Texte der zuletzt gezeigten Sprache stehen,
 * bis das neue da ist — kein Aufblitzen von Schluesseln. Ist gar keines da, ist
 * das ein Fehler im Aufbau (die Seite zeichnet vor dem Laden): laut melden.
 */
export function uebersetze(locale: Locale, key: string, params?: Record<string, string | number>): string {
  let woerterbuch = geladen.get(locale)
  if (woerterbuch) zuletzt = locale
  else if (zuletzt) woerterbuch = geladen.get(zuletzt)
  if (!woerterbuch && !gemeldet.has(locale)) {
    gemeldet.add(locale)
    console.error(`[i18n] Woerterbuch "${locale}" ist nicht geladen; "${key}" bleibt unuebersetzt. Erst ladeWoerterbuch() abwarten (LocaleGate) oder registriereWoerterbuch() aufrufen.`)
  }
  return uebersetzeAus(woerterbuch, geladen.get(RUECKFALL), key, params)
}

/** Nur fuer Tests: Speicher leeren. */
export function leereWoerterbuecherFuerTests(): void {
  geladen.clear(); laufend.clear(); gemeldet.clear()
  zuletzt = null
  stand += 1
  for (const h of hoerer) h()
}
