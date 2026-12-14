/**
 * @fileoverview Was hinter der Tuer steht: Datenbank und Secretary (14.12.2026).
 *
 * @description
 * Mehrere Tueren (Domaenen) koennen dieselbe Datenbank und denselben Secretary
 * nutzen. `bruecke_info` legt das offen, damit der Agent versteht, ob zwei
 * Bruecken in dasselbe Haus fuehren.
 *
 * Sicherheitsgrenze: Ausgegeben werden Art und Name der Datenbank, ein
 * FINGERABDRUCK aus Server und Name (nicht der Server selbst) und vom
 * Secretary nur Schema, Host und Port. Nie: Verbindungs-Zeichenkette,
 * Benutzername, Passwort, Schluessel, Pfad oder Abfrageteil einer Adresse.
 *
 * @module mcp
 */

import { createHash } from 'node:crypto'

/** Eine Datenbank, wie die Bruecke sie zeigt. */
export interface DatenbankSicht {
  art: 'mongodb' | 'postgres' | 'pglite'
  /** Datenbankname (MongoDB, PostgreSQL); `null` bei PGlite. */
  name: string | null
  /** Fingerabdruck aus Server und Name: gleich an zwei Tueren = dieselbe Datenbank. */
  kennung: string
}

export interface InfrastrukturInfo {
  /** Wert von KS_DB_MODE, oder der Grund, warum er nicht gilt. */
  datenbankModus: string
  mongodb: DatenbankSicht | null
  postgres: DatenbankSicht | null
  /** Schema, Host und Port des Secretary; `null` = nicht konfiguriert. */
  secretary: string | null
  hinweis: string
}

/** Die Umgebungswerte, die diese Sicht liest (Tests geben sie direkt). */
export interface InfrastrukturUmgebung {
  KS_DB_MODE?: string
  MONGODB_URI?: string
  MONGODB_DATABASE_NAME?: string
  DATABASE_URL?: string
  SECRETARY_SERVICE_URL?: string
}

const HINWEIS =
  'kennung ist ein Fingerabdruck aus Datenbank-Server und Name: gleiche kennung an zwei Tueren = dieselbe Datenbank. ' +
  'null = an dieser Tuer nicht konfiguriert. Zugangsdaten, Benutzernamen, Schluessel und Server-Adressen der Datenbank gibt die Bruecke nie aus.'

function fingerabdruck(teile: string[]): string {
  return createHash('sha256').update(teile.join('|')).digest('hex').slice(0, 12)
}

/**
 * Host-Teil einer Verbindungs-Zeichenkette (`schema://nutzer:pw@host1,host2/db?x`)
 * ohne Zugangsdaten. Von Hand statt `new URL`, weil MongoDB mehrere Hosts erlaubt.
 */
export function hostOhneZugang(uri: string): { host: string; pfad: string } {
  const ohneSchema = uri.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
  const ende = ohneSchema.search(/[/?]/)
  const autoritaet = ende === -1 ? ohneSchema : ohneSchema.slice(0, ende)
  const rest = ende === -1 ? '' : ohneSchema.slice(ende)
  const host = autoritaet.slice(autoritaet.lastIndexOf('@') + 1).toLowerCase()
  const pfad = rest.startsWith('/') ? rest.slice(1).split('?')[0] : ''
  return { host, pfad }
}

function mongodbSicht(uri: string | undefined, name: string | undefined): DatenbankSicht | null {
  const u = uri?.trim()
  if (!u) return null
  const { host, pfad } = hostOhneZugang(u)
  const dbName = name?.trim() || pfad || null
  return { art: 'mongodb', name: dbName, kennung: fingerabdruck(['mongodb', host, dbName ?? '']) }
}

function postgresSicht(url: string | undefined): DatenbankSicht | null {
  const u = url?.trim()
  if (!u) return null
  if (u.startsWith('pglite:')) {
    return { art: 'pglite', name: null, kennung: fingerabdruck(['pglite', u.slice('pglite:'.length)]) }
  }
  const { host, pfad } = hostOhneZugang(u)
  const dbName = pfad || null
  return { art: 'postgres', name: dbName, kennung: fingerabdruck(['postgres', host, dbName ?? '']) }
}

function secretarySicht(url: string | undefined): string | null {
  const u = url?.trim()
  if (!u) return null
  try {
    return new URL(u).origin
  } catch {
    return 'ungültige Adresse in SECRETARY_SERVICE_URL'
  }
}

/** Reine Variante: baut die Sicht aus den gegebenen Umgebungswerten. */
export function infrastrukturAus(env: InfrastrukturUmgebung): InfrastrukturInfo {
  const modus = env.KS_DB_MODE?.trim()
  return {
    datenbankModus: modus ? modus : 'KS_DB_MODE nicht gesetzt',
    mongodb: mongodbSicht(env.MONGODB_URI, env.MONGODB_DATABASE_NAME),
    postgres: postgresSicht(env.DATABASE_URL),
    secretary: secretarySicht(env.SECRETARY_SERVICE_URL),
    hinweis: HINWEIS,
  }
}

/** Sicht aus der Prozess-Umgebung dieser Instanz. */
export function infrastrukturFuerInfo(): InfrastrukturInfo {
  return infrastrukturAus({
    KS_DB_MODE: process.env.KS_DB_MODE,
    MONGODB_URI: process.env.MONGODB_URI,
    MONGODB_DATABASE_NAME: process.env.MONGODB_DATABASE_NAME,
    DATABASE_URL: process.env.DATABASE_URL,
    SECRETARY_SERVICE_URL: process.env.SECRETARY_SERVICE_URL,
  })
}
