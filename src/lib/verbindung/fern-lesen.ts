/**
 * @fileoverview Lesen ueber die Web-Instanz fuer die dritte Umsetzung (Welle H2).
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
 * Schreiben ueber die Web-Instanz kommt mit Welle H3; bis dahin wirft jede
 * schreibende Methode einer dritten Umsetzung ueber `schreibenKommtMitH3`.
 */
import 'server-only'
import { LOCAL_OWNER_EMAIL } from '@/lib/auth/local-owner'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import { fernDurchgehen, FERN_PERSON } from '@/lib/geraete/fern-daten'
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
  const ergebnis = await fernAufrufMit(verbindung, aufruf, { ...argumente, libraryId: ort.libraryId })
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

/** Fuer schreibende Methoden einer dritten Umsetzung (bis Welle H3). */
export function schreibenKommtMitH3(was: string): never {
  throw new Error(
    `${was}: Diese Library liegt an einer Web-Instanz. Ändern lässt sie sich von hier aus noch nicht ` +
      '(kommt mit Welle H3); bitte in der Web-Instanz im Browser ändern.',
  )
}

/** Fuer Lese-Methoden, die H2 bewusst nicht ueber die Leitung schickt (Verwaltung, Auswertung). */
export function nurAnDerWebInstanz(was: string): never {
  throw new Error(`${was}: Diese Library liegt an einer Web-Instanz; das geht nur dort im Browser.`)
}
