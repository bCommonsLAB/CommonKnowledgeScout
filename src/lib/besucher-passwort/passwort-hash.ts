/**
 * Besucher-Passwort einer oeffentlichen Library: Pruefwert und Zugangs-Cookie.
 *
 * Gespeichert wird nur ein scrypt-Pruefwert mit eigenem Salz, nie das
 * Passwort. Das Cookie traegt Ablauf und Signatur; Schluessel der Signatur ist
 * der Pruefwert selbst. Ein neues Passwort (neues Salz) macht damit alle
 * ausgegebenen Cookies ungueltig, ohne dass jemand eine Liste fuehrt.
 *
 * Reine Funktionen (Node-Crypto), ohne Next.js — siehe `besucher-zugang.ts`.
 */

import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

export const PASSWORT_MIN = 8
export const PASSWORT_MAX = 200
/** Gueltigkeit des Zugangs auf einem Geraet. */
export const ZUGANG_SEKUNDEN = 30 * 24 * 60 * 60

const KENNUNG = 'scrypt1'
const SCHLUESSEL_LAENGE = 32

function ableiten(passwort: string, salz: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    // NFC: dasselbe Passwort mit Umlaut, auf Mac und Windows getippt, ergibt denselben Wert.
    scrypt(passwort.normalize('NFC'), salz, SCHLUESSEL_LAENGE, (fehler, wert) => (fehler ? reject(fehler) : resolve(wert)))
  })
}

/** Verletzung der Laengenregel als Text, sonst `null`. */
export function passwortVerletzung(passwort: unknown): string | null {
  if (typeof passwort !== 'string') return 'Das Passwort muss ein Text sein'
  if (passwort.trim().length < PASSWORT_MIN) return `Das Passwort muss mindestens ${PASSWORT_MIN} Zeichen lang sein`
  if (passwort.length > PASSWORT_MAX) return `Das Passwort darf höchstens ${PASSWORT_MAX} Zeichen lang sein`
  return null
}

export async function erzeugePasswortHash(passwort: string): Promise<string> {
  const salz = randomBytes(16)
  const wert = await ableiten(passwort, salz)
  return [KENNUNG, salz.toString('base64url'), wert.toString('base64url')].join('$')
}

/** Wirft bei einem Pruefwert in unbekanntem Format — nie still „falsch“ oder „richtig“. */
export async function pruefePasswort(passwort: string, hash: string): Promise<boolean> {
  const [kennung, salz, wert] = hash.split('$')
  if (kennung !== KENNUNG || !salz || !wert) throw new Error('Besucher-Passwort: Pruefwert in unbekanntem Format')
  const soll = Buffer.from(wert, 'base64url')
  const ist = await ableiten(passwort, Buffer.from(salz, 'base64url'))
  return soll.length === ist.length && timingSafeEqual(soll, ist)
}

export function zugangsCookieName(libraryId: string): string {
  // Library-IDs sind meist UUIDs; alles andere wird zu cookie-tauglichen Zeichen.
  return `ks_zugang_${Buffer.from(libraryId).toString('base64url')}`
}

function signatur(libraryId: string, ablauf: number, hash: string): Buffer {
  return createHmac('sha256', hash).update(`${libraryId}|${ablauf}`).digest()
}

export function erzeugeZugang(libraryId: string, hash: string, jetzt: number = Date.now()): string {
  const ablauf = Math.floor(jetzt / 1000) + ZUGANG_SEKUNDEN
  return `${ablauf}.${signatur(libraryId, ablauf, hash).toString('base64url')}`
}

export function pruefeZugang(wert: string | undefined, libraryId: string, hash: string, jetzt: number = Date.now()): boolean {
  if (!wert) return false
  const [ablaufText, sig] = wert.split('.')
  if (!/^\d+$/.test(ablaufText) || !sig) return false
  const ablauf = Number(ablaufText)
  if (ablauf * 1000 <= jetzt) return false
  const ist = Buffer.from(sig, 'base64url')
  const soll = signatur(libraryId, ablauf, hash)
  return ist.length === soll.length && timingSafeEqual(ist, soll)
}
