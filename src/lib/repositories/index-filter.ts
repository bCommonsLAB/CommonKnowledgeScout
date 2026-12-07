/**
 * @fileoverview Filter-Beschreibung fuer den Index je Library (Welle P6).
 *
 * @description
 * Plan `library-lebenszyklus` §11.3/§11.10, Leitplanke 1 aus
 * `helfer-schnittstelle-pruefung.md` §7: An der Grenze der Index-Repos geht
 * kein MongoDB-Filterobjekt mehr durch, sondern diese Beschreibung aus reinen
 * Daten. Die MongoDB-Umsetzung uebersetzt sie in ihr Filterobjekt
 * (`index-filter-mongo.ts`, gleiche Abfrage wie vor P6), die SQL-Umsetzung in
 * SQL (`index-filter-sql.ts`); eine spaetere Umsetzung „ueber die
 * Web-Instanz" kann sie unveraendert verschicken.
 *
 * Ein Filter ist eine Liste von Bedingungen, die alle gelten muessen. `feld`
 * ist ein Pfad mit Punkten (`docMetaJson.region`). Wie in MongoDB gilt eine
 * Bedingung an einem Listenfeld, wenn ein Element sie erfuellt.
 */

import 'server-only'

/** Ein einzelner Wert, wie er im Index steht. */
export type IndexWert = string | number | boolean | null

export type IndexBedingung =
  /** Feld hat den Wert (bei Listen: ein Element). `null` heisst auch „fehlt". */
  | { art: 'gleich'; feld: string; wert: IndexWert }
  /** Kein Wert (kein Element) ist gleich; fehlende Felder erfuellen das. */
  | { art: 'ungleich'; feld: string; wert: IndexWert }
  /** Ein Wert (ein Element) ist einer der Werte; leere Liste trifft nichts. */
  | { art: 'einer'; feld: string; werte: IndexWert[] }
  /** Kein Wert (kein Element) ist einer der Werte. */
  | { art: 'keiner'; feld: string; werte: IndexWert[] }
  /** Feld ist vorhanden (auch mit `null`) bzw. fehlt. */
  | { art: 'vorhanden'; feld: string; ja: boolean }
  /** Groesser als (Text nach Bytes, Zahl nach Wert, nur gleiche Art). */
  | { art: 'groesser'; feld: string; wert: string | number }
  /** Feld ist eine Liste. */
  | { art: 'istListe'; feld: string }
  /** Text (oder ein Text-Element) passt zum regulaeren Ausdruck. */
  | { art: 'muster'; feld: string; muster: string; ohneGross: boolean }
  /** Wert als Text (fehlend = leer) passt zum Muster, ohne Gross/klein. */
  | { art: 'musterAlsText'; feld: string; muster: string }
  /** Mindestens einer der Zweige gilt. */
  | { art: 'oder'; zweige: IndexFilter[] }
  /** Alle Teile gelten (eigene Gruppe, z. B. neben einem `oder`). */
  | { art: 'und'; teile: IndexFilter[] }

/** Alle Bedingungen muessen gelten; leer = alles. */
export type IndexFilter = IndexBedingung[]

/** Je Feld die ausgewaehlten Werte (Facetten-Auswahl aus der Adresse). */
export type IndexAuswahl = Record<string, IndexWert[]>

export const f = {
  gleich: (feld: string, wert: IndexWert): IndexBedingung => ({ art: 'gleich', feld, wert }),
  ungleich: (feld: string, wert: IndexWert): IndexBedingung => ({ art: 'ungleich', feld, wert }),
  einer: (feld: string, werte: IndexWert[]): IndexBedingung => ({ art: 'einer', feld, werte }),
  keiner: (feld: string, werte: IndexWert[]): IndexBedingung => ({ art: 'keiner', feld, werte }),
  vorhanden: (feld: string, ja: boolean): IndexBedingung => ({ art: 'vorhanden', feld, ja }),
  groesser: (feld: string, wert: string | number): IndexBedingung => ({ art: 'groesser', feld, wert }),
  istListe: (feld: string): IndexBedingung => ({ art: 'istListe', feld }),
  muster: (feld: string, muster: string, ohneGross: boolean): IndexBedingung => ({ art: 'muster', feld, muster, ohneGross }),
  musterAlsText: (feld: string, muster: string): IndexBedingung => ({ art: 'musterAlsText', feld, muster }),
  oder: (...zweige: IndexFilter[]): IndexBedingung => ({ art: 'oder', zweige }),
  und: (...teile: IndexFilter[]): IndexBedingung => ({ art: 'und', teile }),
}

/** Ist der Wert ein einzelner Index-Wert (kein Objekt, keine Liste)? */
export function istIndexWert(wert: unknown): wert is IndexWert {
  return wert === null || typeof wert === 'string' || typeof wert === 'boolean' || (typeof wert === 'number' && Number.isFinite(wert))
}

/**
 * Facetten-Auswahl als Filter, wie sie die Adresse liefert
 * (`buildFilterFromQuery`): je Feld „einer der Werte"; `shortTitle` steht im
 * Index unter `docMetaJson.shortTitle`.
 */
export function auswahlAlsFilter(auswahl: IndexAuswahl): IndexFilter {
  return Object.entries(auswahl).map(([feld, werte]) =>
    f.einer(feld === 'shortTitle' ? 'docMetaJson.shortTitle' : feld, werte),
  )
}

/**
 * Rohe Facetten-Auswahl (Anfrage-Rumpf, gespeicherte Cache-Parameter): Listen
 * und `{ $in: [...] }` (Form von `buildFilterFromQuery` bis P6) werden „einer
 * der Werte", Einzelwerte „gleich"; `shortTitle` wie oben. Andere Formen sind
 * ein Fehler (kein stilles Durchreichen).
 */
export function rohauswahlAlsFilter(roh: Record<string, unknown> | null | undefined): IndexFilter {
  const filter: IndexFilter = []
  for (const [schluessel, wert] of Object.entries(roh ?? {})) {
    const feld = schluessel === 'shortTitle' ? 'docMetaJson.shortTitle' : schluessel
    if (wert === undefined || wert === null) continue
    const liste = Array.isArray(wert) ? wert : alsInListe(wert)
    if (liste) {
      if (!liste.every(istIndexWert)) throw new Error(`Facetten-Auswahl "${schluessel}": Liste enthaelt Objekte`)
      filter.push(f.einer(feld, liste))
    } else if (istIndexWert(wert)) {
      filter.push(f.gleich(feld, wert))
    } else {
      throw new Error(`Facetten-Auswahl "${schluessel}": unbekannte Form ${JSON.stringify(wert)}`)
    }
  }
  return filter
}

function alsInListe(wert: unknown): unknown[] | null {
  if (typeof wert !== 'object' || wert === null) return null
  const schluessel = Object.keys(wert)
  const liste = (wert as { $in?: unknown }).$in
  return schluessel.length === 1 && Array.isArray(liste) ? liste : null
}

/** Felder, an denen der Filter eine Bedingung stellt (oberste Ebene). */
export function felderImFilter(filter: IndexFilter): string[] {
  return filter.flatMap((b) => ('feld' in b ? [b.feld] : []))
}
