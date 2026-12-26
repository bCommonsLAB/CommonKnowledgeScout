/**
 * @fileoverview Format der Instanz-Sicherung einer Library als JSONL (ADR 0015, UC14, E16).
 *
 * @description
 * Veroeffentlichte Beschreibung: `docs/contracts/instanzdaten-export-format.md`.
 * Eine Zeile je Datensatz: zuerst der Kopf, dann die Daten, zuletzt die
 * Ende-Zeile mit den Zeilenzahlen (eine abgeschnittene Datei ist daran
 * erkennbar). Werte in MongoDB Extended JSON (relaxed): Zeitpunkte als
 * `{"$date": "…"}`, Objekt-Ids als `{"$oid": "…"}`.
 *
 * Reine Funktionen, kein Datenbank- und kein Speicherzugriff.
 *
 * @module library/instanzdaten-format
 */

import { BSON } from 'mongodb'

export const INSTANZDATEN_FORMAT = 'knowledgescout.instanzdaten'
export const INSTANZDATEN_VERSION = 1

/** Was sich je Library sichern laesst. Reihenfolge = Reihenfolge in der Datei. */
export const INSTANZ_BEREICHE = ['mitglieder', 'sterne', 'kommentare', 'chats', 'fragen', 'verbrauch'] as const
export type InstanzBereich = (typeof INSTANZ_BEREICHE)[number]

/** Art einer Datenzeile. `quelle` ordnet den Storage-Ids in Sternen und Kommentaren Pfade im Ordner zu. */
export const ZEILEN_ARTEN = ['mitglied', 'zugangsanfrage', 'stern', 'kommentar', 'chat', 'frage', 'verbrauch', 'quelle'] as const
export type ZeilenArt = (typeof ZEILEN_ARTEN)[number]

/** Bereiche mit Angaben zu Personen (Mail-Adressen, Fragen, Gespraeche) — alle ausser dem Verbrauch. */
export const PERSONENBEZOGEN: ReadonlySet<InstanzBereich> = new Set(['mitglieder', 'sterne', 'kommentare', 'chats', 'fragen'])

/** Felder, die nie in die Sicherung gehen: Einladungs-Token sind Zugangsgeheimnisse. */
const GEHEIM = new Set(['inviteToken'])

export function pruefeBereiche(bereiche: readonly string[]): InstanzBereich[] {
  if (bereiche.length === 0) throw new Error(`Kein Bereich genannt — moeglich: ${INSTANZ_BEREICHE.join(', ')}`)
  const unbekannt = bereiche.filter((b) => !(INSTANZ_BEREICHE as readonly string[]).includes(b))
  if (unbekannt.length > 0) throw new Error(`Unbekannter Bereich: ${unbekannt.join(', ')} — moeglich: ${INSTANZ_BEREICHE.join(', ')}`)
  return INSTANZ_BEREICHE.filter((b) => bereiche.includes(b))
}

function zeile(wert: Record<string, unknown>): string {
  return `${BSON.EJSON.stringify(wert, undefined, 0, { relaxed: true })}\n`
}

export function kopfZeile(args: { library: { id: string; label: string }; bereiche: InstanzBereich[]; jetzt?: Date }): string {
  return zeile({
    art: 'kopf', format: INSTANZDATEN_FORMAT, formatVersion: INSTANZDATEN_VERSION,
    geschriebenAm: (args.jetzt ?? new Date()).toISOString(),
    library: { id: args.library.id, label: args.library.label },
    bereiche: args.bereiche,
  })
}

const ohne = (daten: object): Record<string, unknown> => Object.fromEntries(Object.entries(daten).filter(([feld]) => !GEHEIM.has(feld)))

/** Datenzeile ohne Geheimnis-Felder; auch das Angebot einer neuen Rolle am Mitglied traegt einen Token. */
export function datenZeile(art: ZeilenArt, daten: Record<string, unknown>): string {
  const ohneGeheimnis = ohne(daten)
  const angebot = ohneGeheimnis.rollenwechsel
  if (angebot && typeof angebot === 'object') ohneGeheimnis.rollenwechsel = ohne(angebot)
  return zeile({ art, daten: ohneGeheimnis })
}

export function endeZeile(zeilen: Partial<Record<ZeilenArt, number>>): string {
  return zeile({ art: 'ende', zeilen })
}

export function instanzdatenDateiName(libraryId: string, jetzt: Date = new Date()): string {
  const stempel = jetzt.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  return `instanzdaten-${libraryId}-${stempel}.jsonl`
}

export interface GeleseneInstanzdaten {
  kopf: { formatVersion: number; geschriebenAm: string; library: { id: string; label: string }; bereiche: string[] }
  zeilen: Array<{ art: string; daten: Record<string, unknown> }>
}

/**
 * Liest eine Sicherung und prueft Kopf, Ende-Zeile und Zeilenzahlen. Fuer
 * Tests und fuer den Import (Stufe 2); wirft, statt eine unvollstaendige
 * Datei als vollstaendig zu behandeln.
 */
export function leseInstanzdaten(text: string): GeleseneInstanzdaten {
  const roh = text.split('\n').filter((z) => z.trim() !== '').map((z, i) => {
    try {
      return BSON.EJSON.parse(z, { relaxed: true }) as Record<string, unknown>
    } catch (error) {
      throw new Error(`Zeile ${i + 1} ist kein gueltiges JSON: ${error instanceof Error ? error.message : String(error)}`)
    }
  })
  const kopf = roh[0] as GeleseneInstanzdaten['kopf'] & { art?: unknown; format?: unknown } | undefined
  if (!kopf || kopf.art !== 'kopf' || kopf.format !== INSTANZDATEN_FORMAT) throw new Error('Erste Zeile ist kein Kopf einer Instanz-Sicherung')
  if (!Number.isInteger(kopf.formatVersion) || kopf.formatVersion < 1) throw new Error('formatVersion ist keine ganze Zahl ≥ 1')
  if (kopf.formatVersion > INSTANZDATEN_VERSION) {
    throw new Error(`formatVersion ${kopf.formatVersion} ist neuer als diese Anwendung (${INSTANZDATEN_VERSION}) — Anwendung aktualisieren`)
  }
  const ende = roh[roh.length - 1]
  if (roh.length < 2 || ende.art !== 'ende') throw new Error('Ende-Zeile fehlt — die Datei ist unvollstaendig')
  const zeilen = roh.slice(1, -1).map((z) => ({ art: String(z.art), daten: (z.daten ?? {}) as Record<string, unknown> }))
  const gezaehlt: Record<string, number> = {}
  for (const z of zeilen) gezaehlt[z.art] = (gezaehlt[z.art] ?? 0) + 1
  const soll = (ende.zeilen ?? {}) as Record<string, number>
  for (const art of new Set([...Object.keys(soll), ...Object.keys(gezaehlt)])) {
    if ((soll[art] ?? 0) !== (gezaehlt[art] ?? 0)) throw new Error(`Zeilenzahl fuer "${art}" stimmt nicht: Ende-Zeile ${soll[art] ?? 0}, gelesen ${gezaehlt[art] ?? 0}`)
  }
  return { kopf: { formatVersion: kopf.formatVersion, geschriebenAm: kopf.geschriebenAm, library: kopf.library, bereiche: kopf.bereiche }, zeilen }
}
