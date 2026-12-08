/**
 * @fileoverview Eigener Secretary dieses Geraets, von Hand eingetragen (Welle T2, aus PR #598).
 *
 * Normalfall (E10 (b), 08.12.2026): Das Geraet holt fuer jeden Auftrag ein
 * Ticket der Web-Instanz und kennt keinen Secretary-Schluessel. Betreibt ein
 * Buero einen eigenen Secretary, traegt man ihn hier ein: Adresse und
 * Schluessel gelten dann fuer alle verbundenen Libraries dieses Geraets,
 * STATT der Tickets (`secretary-weg.ts`). Kein stiller Wechsel: Welcher Weg
 * lief, steht am Auftrag; scheitert der eigene, holt das Geraet kein Ticket.
 *
 * Der Schluessel liegt verschluesselt in der Verbindungsdatei; die
 * Oberflaeche bekommt nur, ob einer eingetragen ist, und die Adresse.
 * Ohne Verbindung gibt es nichts einzutragen: Lokale Libraries tragen ihren
 * Zugang in ihren eigenen Einstellungen.
 */
import 'server-only'
import { holeGeraeteBruecke } from './geraete-bruecke'
import { leseVerbindung, schreibeVerbindung } from './verbindung-ablage'

/** Fehler, deren Text die Person lesen soll (Route antwortet 400). */
export class SecretaryHandFehler extends Error {}

export type SecretaryHandStand =
  | { eingetragen: false }
  | { eingetragen: true; adresse: string; eingetragenAm: string }

const LOKALE_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])
const MAX_SCHLUESSEL = 500

/**
 * Adresse des Secretary: https, http nur auf diesem Rechner (der Schluessel
 * geht mit jedem Aufruf mit). Ein Pfad bleibt erhalten (z. B. `/api`).
 */
export function normalisiereSecretaryAdresse(roh: unknown): string {
  if (typeof roh !== 'string' || roh.trim() === '') throw new SecretaryHandFehler('Bitte die Adresse des Secretary eingeben.')
  let url: URL
  try {
    url = new URL(roh.trim())
  } catch {
    throw new SecretaryHandFehler('Das ist keine vollständige Adresse. Beispiel: https://secretary.beispiel.org')
  }
  if (url.username !== '' || url.password !== '') throw new SecretaryHandFehler('Die Adresse darf keine Zugangsdaten enthalten.')
  if (url.search !== '' || url.hash !== '') throw new SecretaryHandFehler('Die Adresse darf keine Parameter enthalten.')
  if (url.protocol === 'http:' && !LOKALE_HOSTS.has(url.hostname)) {
    throw new SecretaryHandFehler('Nur verschlüsselte Adressen (https://) sind erlaubt; http nur für diesen Rechner.')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new SecretaryHandFehler('Nur Adressen mit https:// sind erlaubt.')
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '')
}

function pruefeSchluessel(roh: unknown): string {
  if (typeof roh !== 'string' || roh.trim() === '') throw new SecretaryHandFehler('Bitte den Schlüssel des Secretary eingeben.')
  const schluessel = roh.trim()
  if (schluessel.length > MAX_SCHLUESSEL || /\s/.test(schluessel)) {
    throw new SecretaryHandFehler('Der Schlüssel hat keine gültige Form (ohne Leerzeichen, höchstens 500 Zeichen).')
  }
  return schluessel
}

async function verbindungZumAendern() {
  const bruecke = holeGeraeteBruecke()
  const v = bruecke ? await leseVerbindung(bruecke) : null
  if (!bruecke || !v) throw new SecretaryHandFehler('Ein eigener Secretary gilt für verbundene Libraries; diese App ist mit keiner Web-Instanz verbunden.')
  return { bruecke, v }
}

export async function secretaryHandStand(): Promise<SecretaryHandStand> {
  const bruecke = holeGeraeteBruecke()
  const hand = bruecke ? (await leseVerbindung(bruecke))?.secretary?.hand : undefined
  return hand ? { eingetragen: true, adresse: hand.adresse, eingetragenAm: hand.eingetragenAm } : { eingetragen: false }
}

export async function secretaryHandEintragen(adresseRoh: unknown, schluesselRoh: unknown): Promise<SecretaryHandStand> {
  const adresse = normalisiereSecretaryAdresse(adresseRoh)
  const schluessel = pruefeSchluessel(schluesselRoh)
  const { bruecke, v } = await verbindungZumAendern()
  const eingetragenAm = new Date().toISOString()
  await schreibeVerbindung(bruecke, { ...v, secretary: { ...v.secretary, hand: { adresse, schluessel, eingetragenAm } } })
  console.info('[Verbindung] Eigener Secretary eingetragen', { adresse })
  return { eingetragen: true, adresse, eingetragenAm }
}

export async function secretaryHandEntfernen(): Promise<SecretaryHandStand> {
  const { bruecke, v } = await verbindungZumAendern()
  if (v.secretary?.hand) {
    const secretary = { ...v.secretary }
    delete secretary.hand
    await schreibeVerbindung(bruecke, { ...v, secretary })
    console.info('[Verbindung] Eigener Secretary entfernt')
  }
  return { eingetragen: false }
}
