/**
 * @fileoverview Formen von Geraete-Schluessel, Einmal-Code und Pruefwort (Welle O4, H1).
 *
 * - Schluessel `ksg_<64 Hex>`: 32 Zufallsbytes. Bewusst OHNE Signatur des
 *   MCP-Geheimnisses und ohne Punkte (Clerk liest punktgetrennte Bearer als
 *   Sitzungs-Token, siehe `mcp/account-key.ts`). Pruefung nur ueber den
 *   SHA-256-Pruefwert in der Datenbank der Web-Instanz.
 * - Einmal-Code `ksc_<64 Hex>`: kurzlebig, nur zusammen mit dem Pruefwort
 *   der App einloesbar.
 * - Pruefwort (PKCE, RFC 7636, S256): Die App behaelt es, die Web-Instanz
 *   bekommt vorab nur seine Pruefsumme.
 *
 * Wird auf beiden Seiten gebraucht (Web-Instanz: pruefen; App: erzeugen), nur
 * im Server-Prozess.
 */
import 'server-only'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

const SCHLUESSEL_MUSTER = /^ksg_[0-9a-f]{64}$/
const CODE_MUSTER = /^ksc_[0-9a-f]{64}$/
const KENNUNG_MUSTER = /^[0-9a-f]{16}$/
/** base64url ohne Auffuellung; RFC 7636 verlangt 43–128 Zeichen. */
const PRUEFWORT_MUSTER = /^[A-Za-z0-9_-]{43,128}$/
/** SHA-256 als base64url ist genau 43 Zeichen lang. */
const CHALLENGE_MUSTER = /^[A-Za-z0-9_-]{43}$/

export function neuerSchluessel(): string {
  return `ksg_${randomBytes(32).toString('hex')}`
}

export function neuerCode(): string {
  return `ksc_${randomBytes(32).toString('hex')}`
}

export function neueKennung(): string {
  return randomBytes(8).toString('hex')
}

export function istSchluesselForm(wert: string): boolean {
  return SCHLUESSEL_MUSTER.test(wert)
}

export function istCodeForm(wert: string): boolean {
  return CODE_MUSTER.test(wert)
}

export function istKennungForm(wert: string): boolean {
  return KENNUNG_MUSTER.test(wert)
}

export function istPruefwortForm(wert: string): boolean {
  return PRUEFWORT_MUSTER.test(wert)
}

export function istChallengeForm(wert: string): boolean {
  return CHALLENGE_MUSTER.test(wert)
}

/** Pruefwert fuer die Datenbank (nie der Klartext). */
export function pruefwert(wert: string): string {
  return createHash('sha256').update(wert, 'utf8').digest('hex')
}

/** Neues Pruefwort der App (32 Zufallsbytes, base64url). */
export function neuesPruefwort(): string {
  return randomBytes(32).toString('base64url')
}

/** Pruefsumme eines Pruefworts (PKCE S256). */
export function challengeAus(pruefwort: string): string {
  return createHash('sha256').update(pruefwort, 'ascii').digest('base64url')
}

/** Passt das Pruefwort zur gespeicherten Pruefsumme? Vergleich in fester Zeit. */
export function pruefwortPasst(pruefwort: string, challenge: string): boolean {
  if (!istPruefwortForm(pruefwort) || !istChallengeForm(challenge)) return false
  const a = Buffer.from(challengeAus(pruefwort), 'ascii')
  const b = Buffer.from(challenge, 'ascii')
  return a.length === b.length && timingSafeEqual(a, b)
}
