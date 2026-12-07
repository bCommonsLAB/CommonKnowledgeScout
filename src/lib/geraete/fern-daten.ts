/**
 * @fileoverview Was ueber die Fern-Route geht, in beide Richtungen (Welle H2).
 *
 * JSON kennt kein Datum: Ein `Date` reist als `{ "@datum": "<ISO>" }` und
 * kommt auf der anderen Seite wieder als `Date` an. Die Repos liefern und
 * erwarten `Date` (Chat, Frage, Vorlage), darum wandelt die Leitung beides.
 *
 * Person: An der Web-Instanz handelt ein Geraet als die Person des
 * Schluessels, auf dem Geraet heisst dieselbe Person mit ihrer lokalen
 * Kennung (`lokal@knowledgescout.invalid`). Die Web-Instanz ersetzt darum in
 * jeder Antwort das Feld `userEmail` der Person durch `@person`; das Geraet
 * setzt seine Kennung ein. So vergleichen die Fassaden auf dem Geraet
 * (eigener Chat, eigene Frage) wie bisher, und die Adresse der Person
 * verlaesst die Web-Instanz nicht ohne Grund. Andere Personen (Themen-
 * uebersicht, Stimmen) bleiben, wie die Web-Instanz sie ihren Mitgliedern zeigt.
 */
import 'server-only'

/** Platzhalter fuer „die Person dieses Geraets“ in `userEmail`. */
export const FERN_PERSON = '@person'

const DATUM = '@datum'

/** Text fuer die Leitung: wie `JSON.stringify`, Daten als `{ "@datum": … }`. */
export function fernText(wert: unknown): string {
  return JSON.stringify(wert, function ersetzen(this: Record<string, unknown>, schluessel: string, w: unknown) {
    const roh = this[schluessel]
    return roh instanceof Date ? { [DATUM]: roh.toISOString() } : w
  })
}

function istDatumHuelle(wert: object): wert is { [DATUM]: string } {
  const schluessel = Object.keys(wert)
  return schluessel.length === 1 && schluessel[0] === DATUM && typeof (wert as Record<string, unknown>)[DATUM] === 'string'
}

/**
 * Geht durch gelesene Daten: Datums-Huellen werden `Date`, `userEmail` mit
 * `von` wird `nach`. Ohne Personen-Tausch `von`/`nach` weglassen.
 */
export function fernDurchgehen(roh: unknown, person?: { von: string; nach: string }): unknown {
  if (Array.isArray(roh)) return roh.map((e) => fernDurchgehen(e, person))
  if (roh === null || typeof roh !== 'object') return roh
  if (istDatumHuelle(roh)) {
    const datum = new Date(roh[DATUM])
    if (Number.isNaN(datum.getTime())) throw new Error(`Ungültiges Datum über die Fern-Route: ${roh[DATUM]}`)
    return datum
  }
  const aus: Record<string, unknown> = {}
  for (const [k, w] of Object.entries(roh as Record<string, unknown>)) {
    aus[k] = person && k === 'userEmail' && w === person.von ? person.nach : fernDurchgehen(w, person)
  }
  return aus
}

/** Nur schlichte Objekte durchgehen; `Date`, `ObjectId`, `Buffer` macht `JSON` selbst. */
function istSchlichtesObjekt(wert: unknown): wert is Record<string, unknown> {
  if (wert === null || typeof wert !== 'object') return false
  const proto = Object.getPrototypeOf(wert)
  return proto === Object.prototype || proto === null
}

/**
 * Web-Seite: verbirgt die Adresse der Person in einer Antwort (vor `fernText`).
 * Datumswerte bleiben `Date`, damit `fernText` sie einpackt.
 */
export function personVerbergen(wert: unknown, userEmail: string): unknown {
  if (Array.isArray(wert)) return wert.map((e) => personVerbergen(e, userEmail))
  if (!istSchlichtesObjekt(wert)) return wert
  const aus: Record<string, unknown> = {}
  for (const [k, w] of Object.entries(wert as Record<string, unknown>)) {
    aus[k] = k === 'userEmail' && typeof w === 'string' && w.toLowerCase() === userEmail.toLowerCase()
      ? FERN_PERSON
      : personVerbergen(w, userEmail)
  }
  return aus
}
