/**
 * @fileoverview Lesen und Schreiben ueber die Web-Instanz fuer die dritte Umsetzung (Wellen H2, H3).
 *
 * Die Repos einer verbundenen Library (`*-web.ts` unter
 * `src/lib/repositories/`) schicken ihre lesenden Aufrufe hierher. Jeder
 * Aufruf traegt die Library-Kennung; die Web-Instanz prueft Schluessel und
 * Leserecht je Aufruf. Jeder Fehlschlag wirft mit Klartext
 * (`WebInstanzFehler`), nie ein leeres Ergebnis:
 * - nicht erreichbar: „Die Web-Instanz … ist gerade nicht erreichbar.“
 * - widerrufen: „Dieses Geraet ist an der Web-Instanz nicht mehr
 *   zugelassen“; die App vergisst dann alle Libraries dieser Verbindung.
 * - kein Zugriff: die Person darf die Library dort nicht (mehr) lesen.
 *
 * Welle H3: Schreibende Aufrufe gehen denselben Weg (`fernSchreiben`); die
 * Web-Instanz prueft dafuer ein schreibendes Recht (Eigenes oder
 * Mitgestalten). Was ueber die Leitung noch nicht geht, wirft ueber
 * `kommtMitWelle` mit dem Namen der Welle, die es bringt, oder ueber
 * `nurAnDerWebInstanz`, wenn es dort bleibt.
 */
import 'server-only'
import { LOCAL_OWNER_EMAIL } from '@/lib/auth/local-owner'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import { fernDurchgehen, FERN_PERSON, personVerbergen } from '@/lib/geraete/fern-daten'
import { vergissLibrariesDerVerbindung } from './datenort-merken'
import { aktuelleVerbindung, fernAufrufMit, type FernGrund } from './fern-client'

/** Lesen an der Web-Instanz gescheitert; `grund` fuer Routen und Oberflaeche. */
export class WebInstanzFehler extends Error {
  constructor(readonly grund: FernGrund, meldung: string) {
    super(meldung)
    this.name = 'WebInstanzFehler'
  }
}

/**
 * Schickt einen lesenden Aufruf fuer die Library an ihre Web-Instanz und gibt
 * die Antwort mit `Date`-Werten und der lokalen Person zurueck.
 */
export async function fernLesen(ort: WebInstanzOrt, aufruf: string, argumente: Record<string, unknown> = {}): Promise<unknown> {
  const verbindung = await aktuelleVerbindung()
  if (!verbindung) {
    throw new WebInstanzFehler('nicht-verbunden', `Die Library liegt an der Web-Instanz ${ort.adresse}, aber diese App ist mit keiner Web-Instanz verbunden.`)
  }
  if (verbindung.adresse !== ort.adresse) {
    throw new WebInstanzFehler('fehler', `Die Library liegt an ${ort.adresse}, die App ist aber mit ${verbindung.adresse} verbunden.`)
  }
  // Die lokale Kennung der Person geht nicht ueber die Leitung (`@person`);
  // die Web-Instanz setzt ohnehin die Person des Schluessels ein.
  const ausgehend = personVerbergen({ ...argumente, libraryId: ort.libraryId }, LOCAL_OWNER_EMAIL)
  const ergebnis = await fernAufrufMit(verbindung, aufruf, ausgehend)
  if (!ergebnis.ok) {
    if (ergebnis.grund === 'abgelehnt') await vergissLibrariesDerVerbindung()
    throw new WebInstanzFehler(ergebnis.grund, ergebnis.meldung)
  }
  return fernDurchgehen(ergebnis.daten, { von: FERN_PERSON, nach: LOCAL_OWNER_EMAIL })
}

/** Liste aus der Antwort; eine andere Form ist ein Fehler. */
export function alsListe<T>(roh: unknown, aufruf: string): T[] {
  if (!Array.isArray(roh)) throw new WebInstanzFehler('fehler', `Antwort der Web-Instanz auf „${aufruf}“ ist keine Liste.`)
  return roh as T[]
}

/** Objekt oder null aus der Antwort; eine andere Form ist ein Fehler. */
export function alsObjektOderNull<T>(roh: unknown, aufruf: string): T | null {
  if (roh !== null && (typeof roh !== 'object' || Array.isArray(roh))) {
    throw new WebInstanzFehler('fehler', `Antwort der Web-Instanz auf „${aufruf}“ hat eine unbekannte Form.`)
  }
  return roh as T | null
}

/** Zahl aus der Antwort; eine andere Form ist ein Fehler. */
export function alsZahl(roh: unknown, aufruf: string): number {
  if (typeof roh !== 'number') throw new WebInstanzFehler('fehler', `Antwort der Web-Instanz auf „${aufruf}“ ist keine Zahl.`)
  return roh
}

/**
 * Schreibender Aufruf fuer die Library an ihrer Web-Instanz (Welle H3).
 * Gleicher Weg und gleiche Fehler wie `fernLesen`; zusaetzlich antwortet die
 * Web-Instanz mit 403, wenn die Person dort nicht schreiben darf.
 */
export const fernSchreiben = fernLesen

/** Was eine schreibende Methode als Antwort erwartet: `{ ok: true }`. */
export function alsErledigt(roh: unknown, aufruf: string): void {
  if (roh === null || typeof roh !== 'object' || (roh as { ok?: unknown }).ok !== true) {
    throw new WebInstanzFehler('fehler', `Antwort der Web-Instanz auf „${aufruf}“ bestätigt das Schreiben nicht.`)
  }
}

/** Die Welle, die einen Weg ueber die Web-Instanz bringt (Plan offline-desktop §6). */
export type NaechsteWelle = 'H3b' | 'H4'

const WAS_DIE_WELLE_BRINGT: Readonly<Record<NaechsteWelle, string>> = {
  H3b: 'Dateien, Archiv und Einstellungen einer verbundenen Library kommen mit Welle H3b',
  H4: 'Aufträge über die Web-Instanz kommen mit Welle H4',
}

/** Fuer Methoden einer dritten Umsetzung, deren Weg noch nicht gebaut ist. */
export function kommtMitWelle(was: string, welle: NaechsteWelle): never {
  throw new Error(
    `${was}: Diese Library liegt an einer Web-Instanz. Das geht von hier aus noch nicht ` +
      `(${WAS_DIE_WELLE_BRINGT[welle]}); bitte in der Web-Instanz im Browser.`,
  )
}

/** Fuer Methoden, die bewusst nicht ueber die Leitung gehen (Verwaltung, Auswertung). */
export function nurAnDerWebInstanz(was: string): never {
  throw new Error(`${was}: Diese Library liegt an einer Web-Instanz; das geht nur dort im Browser.`)
}
