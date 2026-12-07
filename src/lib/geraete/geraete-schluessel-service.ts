/**
 * @fileoverview Geraete-Schluessel der Web-Instanz: ausstellen, einloesen,
 * aufloesen, auflisten, widerrufen (Welle O4, H1).
 *
 * Ablauf (Plan `offline-desktop` §6, O4):
 * 1. Die angemeldete Person bestaetigt im Fenster der App „Geraet verbinden“
 *    → `anfrageStellen` legt einen Eintrag mit Einmal-Code an (5 Minuten).
 * 2. Die App loest den Code mit ihrem Pruefwort ein → `codeEinloesen`
 *    erzeugt den Schluessel; der Klartext existiert genau einmal, als
 *    Rueckgabe. Gespeichert wird nur sein Pruefwert.
 * 3. Jeder Aufruf der Fern-Route → `schluesselAufloesen`.
 *
 * Der Schluessel ist getrennt vom MCP-Kontoschluessel: eigenes Format,
 * eigene Domaene, eigene Route. Er handelt als seine Person und darf nie mehr
 * als sie; was sie darf, prueft die Fern-Route bei jedem Aufruf neu.
 */
import 'server-only'
import { geraeteSchluessel, type GeraeteInhaber, type VerbundenesGeraet } from '@/lib/repositories/geraete-schluessel-repo'
import {
  istChallengeForm, istCodeForm, istKennungForm, istSchluesselForm, neueKennung, neuerCode, neuerSchluessel,
  pruefwert, pruefwortPasst,
} from './geraete-format'

/** So lange gilt der Einmal-Code nach der Bestaetigung. */
export const CODE_GUELTIG_MS = 5 * 60 * 1000
/** Obergrenze verbundener Geraete je Person (wie bei den MCP-Schluesseln). */
export const MAX_GERAETE_JE_PERSON = 10
export const MAX_GERAETENAME_LAENGE = 60

/** Fachlicher Eingabefehler: Route antwortet 400, nicht 500. */
export class GeraeteEingabeFehler extends Error {}

/** Code unbekannt, abgelaufen, schon eingeloest oder Pruefwort falsch: Route antwortet 401. */
export class GeraeteCodeAbgelehnt extends Error {}

export function normalisiereGeraetName(roh: unknown): string {
  if (typeof roh !== 'string') throw new GeraeteEingabeFehler('Name des Geräts fehlt')
  const name = roh.trim().replace(/\s+/g, ' ')
  if (name === '') throw new GeraeteEingabeFehler('Name des Geräts fehlt')
  if (name.length > MAX_GERAETENAME_LAENGE) {
    throw new GeraeteEingabeFehler(`Name des Geräts ist zu lang (höchstens ${MAX_GERAETENAME_LAENGE} Zeichen)`)
  }
  return name
}

/** Schritt 1: Einmal-Code fuer ein Geraet der angemeldeten Person. */
export async function anfrageStellen(userEmail: string, geraetNameRoh: unknown, challengeRoh: unknown): Promise<string> {
  const email = userEmail.trim()
  if (email === '') throw new Error('Geraete-Anfrage ohne E-Mail der Person')
  const geraetName = normalisiereGeraetName(geraetNameRoh)
  if (typeof challengeRoh !== 'string' || !istChallengeForm(challengeRoh)) {
    throw new GeraeteEingabeFehler('Prüfsumme der App fehlt oder hat eine falsche Form')
  }
  const speicher = await geraeteSchluessel()
  const jetzt = new Date()
  await speicher.abgelaufeneEntfernen(jetzt)
  if ((await speicher.liste(email)).length >= MAX_GERAETE_JE_PERSON) {
    throw new GeraeteEingabeFehler(
      `Höchstens ${MAX_GERAETE_JE_PERSON} verbundene Geräte — bitte zuerst ein nicht mehr genutztes trennen`,
    )
  }
  const code = neuerCode()
  await speicher.anfrageAnlegen({
    kennung: neueKennung(), userEmail: email, geraetName, codeHash: pruefwert(code), challenge: challengeRoh,
    codeGueltigBis: new Date(jetzt.getTime() + CODE_GUELTIG_MS), angelegtAm: jetzt,
  })
  return code
}

/** Schritt 2: Code + Pruefwort gegen den Schluessel. Wirft `GeraeteCodeAbgelehnt`. */
export async function codeEinloesen(codeRoh: unknown, pruefwortRoh: unknown): Promise<{ schluessel: string; kennung: string }> {
  if (typeof codeRoh !== 'string' || !istCodeForm(codeRoh) || typeof pruefwortRoh !== 'string') {
    throw new GeraeteCodeAbgelehnt('Code oder Prüfwort fehlt')
  }
  const speicher = await geraeteSchluessel()
  const codeHash = pruefwert(codeRoh)
  const anfrage = await speicher.anfrageFinden(codeHash)
  const jetzt = new Date()
  if (!anfrage) throw new GeraeteCodeAbgelehnt('Code unbekannt oder schon eingelöst')
  if (anfrage.codeGueltigBis.getTime() < jetzt.getTime()) throw new GeraeteCodeAbgelehnt('Code abgelaufen')
  if (!pruefwortPasst(pruefwortRoh, anfrage.challenge)) throw new GeraeteCodeAbgelehnt('Prüfwort passt nicht zum Code')
  const schluessel = neuerSchluessel()
  if (!(await speicher.aktivieren(anfrage.kennung, codeHash, pruefwert(schluessel), jetzt))) {
    throw new GeraeteCodeAbgelehnt('Code wurde inzwischen eingelöst')
  }
  return { schluessel, kennung: anfrage.kennung }
}

/** Schritt 3: Wer steht hinter diesem Bearer-Token? `null` = kein gueltiger Geraete-Schluessel. */
export async function schluesselAufloesen(token: string | null): Promise<GeraeteInhaber | null> {
  if (token === null || !istSchluesselForm(token)) return null
  const speicher = await geraeteSchluessel()
  const inhaber = await speicher.inhaber(pruefwert(token))
  if (inhaber) await speicher.benutzt(inhaber.kennung, new Date())
  return inhaber
}

/** Geraete-Seite: aktive Geraete der Person, ohne Pruefwerte. */
export async function geraeteListen(userEmail: string): Promise<VerbundenesGeraet[]> {
  return (await geraeteSchluessel()).liste(userEmail.trim())
}

/** Widerruft ein Geraet der Person; `false` = nicht (mehr) vorhanden. */
export async function geraetWiderrufen(userEmail: string, kennung: string): Promise<boolean> {
  if (!istKennungForm(kennung)) throw new GeraeteEingabeFehler('Ungültige Kennung des Geräts')
  return (await geraeteSchluessel()).entfernen(userEmail.trim(), kennung)
}
