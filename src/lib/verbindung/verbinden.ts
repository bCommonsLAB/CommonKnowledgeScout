/**
 * @fileoverview Verbinden, Stand und Trennen auf dem Geraet (Welle O4).
 *
 * Ablauf (Plan `offline-desktop` §6, O4): Adresse pruefen → Kennzeichen der
 * Web-Instanz abfragen → Pruefwort erzeugen → Anmelde-Fenster → Einmal-Code
 * abfangen → mit Pruefwort einloesen → Schluessel verschluesselt ablegen.
 * Die Person sieht den Schluessel nie; die Oberflaeche bekommt nur den Stand.
 * Die App bleibt dabei lokal bedienbar: kein Neustart, kein Moduswechsel.
 */
import 'server-only'
import { randomBytes } from 'node:crypto'
import { hostname } from 'node:os'
import { vergissVerbundeneLibraries } from '@/lib/db/datenort'
import { challengeAus, istSchluesselForm, neuesPruefwort } from '@/lib/geraete/geraete-format'
import { istGeraeteInfo } from '@/lib/geraete/geraete-info'
import { normalisiereAdresse } from './adresse'
import { fernAufrufMit } from './fern-client'
import { holeGeraeteBruecke, type GeraeteBruecke } from './geraete-bruecke'
import { leseVerbindung, schreibeVerbindung } from './verbindung-ablage'

/** Fehler, deren Text die Person lesen soll (Route antwortet 400/409). */
export class VerbindenFehler extends Error {}

export type VerbindungsStand =
  | { moeglich: false; grund: string; verbunden: false }
  | { moeglich: true; verbunden: false; stoerung?: string }
  | { moeglich: true; verbunden: true; adresse: string; geraetName: string; verbundenAm: string }

const ZEITLIMIT_MS = 15_000
let laeuft = false

/** Bruecke mit sicherer Ablage, sonst ein Fehler mit Begruendung. */
function sichereBruecke(): GeraeteBruecke {
  const bruecke = holeGeraeteBruecke()
  if (!bruecke) {
    throw new VerbindenFehler('Diese Instanz kann sich nicht verbinden: Nur die Desktop-App legt den Schlüssel sicher ab.')
  }
  if (!bruecke.ablageSicher()) {
    throw new VerbindenFehler(
      'Der Schlüsselbund dieses Systems steht nicht zur Verfügung. Ohne ihn verbindet die App nicht, ' +
        'weil der Zugang sonst unverschlüsselt auf dem Gerät läge.',
    )
  }
  return bruecke
}

export async function verbindungsStand(): Promise<VerbindungsStand> {
  let bruecke: GeraeteBruecke
  try {
    bruecke = sichereBruecke()
  } catch (error) {
    if (error instanceof VerbindenFehler) return { moeglich: false, grund: error.message, verbunden: false }
    throw error
  }
  let v: Awaited<ReturnType<typeof leseVerbindung>>
  try {
    v = await leseVerbindung(bruecke)
  } catch (error) {
    // Unlesbare Ablage: laut melden; „Trennen“ raeumt sie weg.
    return { moeglich: true, verbunden: false, stoerung: error instanceof Error ? error.message : String(error) }
  }
  if (!v) return { moeglich: true, verbunden: false }
  return { moeglich: true, verbunden: true, adresse: v.adresse, geraetName: v.geraetName, verbundenAm: v.verbundenAm }
}

async function pruefeWebInstanz(adresse: string): Promise<void> {
  let roh: unknown = null
  try {
    const antwort = await fetch(`${adresse}/api/geraete/info`, { signal: AbortSignal.timeout(ZEITLIMIT_MS), cache: 'no-store' })
    roh = antwort.ok ? await antwort.json().catch(() => null) : null
  } catch {
    throw new VerbindenFehler(`Unter ${adresse} antwortet niemand. Stimmt die Adresse, und ist das Netz da?`)
  }
  if (!istGeraeteInfo(roh)) {
    throw new VerbindenFehler(`Unter ${adresse} antwortet keine KnowledgeScout-Web-Instanz, die Geräte verbindet.`)
  }
}

function geraetName(): string {
  const name = hostname().trim().slice(0, 60)
  if (name === '') throw new VerbindenFehler('Der Name dieses Rechners ist leer; ohne Namen lässt sich das Gerät nicht verbinden.')
  return name
}

async function einloesen(adresse: string, code: string, pruefwort: string): Promise<{ schluessel: string; kennung: string }> {
  const antwort = await fetch(`${adresse}/api/geraete/einloesen`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, pruefwort }),
    signal: AbortSignal.timeout(ZEITLIMIT_MS),
    cache: 'no-store',
  })
  const daten = (await antwort.json().catch(() => null)) as { schluessel?: unknown; kennung?: unknown } | null
  if (!antwort.ok || typeof daten?.schluessel !== 'string' || !istSchluesselForm(daten.schluessel) || typeof daten.kennung !== 'string') {
    throw new VerbindenFehler(`Die Web-Instanz hat die Anmeldung nicht bestätigt (Status ${antwort.status}). Bitte noch einmal verbinden.`)
  }
  return { schluessel: daten.schluessel, kennung: daten.kennung }
}

/** Fenster geschlossen, Zeit abgelaufen, Seite nicht ladbar: die Person soll den Grund lesen. */
async function anmelden(bruecke: GeraeteBruecke, start: string, rueck: string): Promise<string> {
  try {
    return await bruecke.anmeldeFenster(start, rueck)
  } catch (error) {
    throw new VerbindenFehler(error instanceof Error ? error.message : String(error))
  }
}

/** Verbindet dieses Geraet; haelt waehrenddessen das Anmelde-Fenster offen. */
export async function verbinden(adresseRoh: unknown): Promise<VerbindungsStand> {
  const bruecke = sichereBruecke()
  if (laeuft) throw new VerbindenFehler('Ein Anmelde-Fenster ist schon offen.')
  laeuft = true
  try {
    const bestehend = await leseVerbindung(bruecke)
    if (bestehend) throw new VerbindenFehler(`Schon verbunden mit ${bestehend.adresse}. Bitte zuerst trennen.`)
    const adresse = normalisiereAdresse(adresseRoh)
    await pruefeWebInstanz(adresse)

    const pruefwort = neuesPruefwort()
    const zustand = randomBytes(16).toString('hex')
    const name = geraetName()
    const start = `${adresse}/geraet-verbinden?${new URLSearchParams({ name, challenge: challengeAus(pruefwort), zustand })}`
    const ziel = new URL(await anmelden(bruecke, start, `${adresse}/geraet-verbinden/fertig`))
    if (ziel.searchParams.get('zustand') !== zustand) throw new VerbindenFehler('Die Antwort gehört nicht zu dieser Anmeldung.')
    if (ziel.searchParams.get('abgebrochen') === '1') throw new VerbindenFehler('Verbinden abgebrochen.')
    const code = ziel.searchParams.get('code')
    if (!code) throw new VerbindenFehler('Die Web-Instanz hat keinen Code geliefert.')

    const { schluessel, kennung } = await einloesen(adresse, code, pruefwort)
    const verbundenAm = new Date().toISOString()
    await schreibeVerbindung(bruecke, { fassung: 1, adresse, kennung, geraetName: name, schluessel, verbundenAm })
    console.info('[Verbindung] Geraet verbunden', { adresse, kennung })
    return { moeglich: true, verbunden: true, adresse, geraetName: name, verbundenAm }
  } finally {
    laeuft = false
  }
}

export interface TrennErgebnis {
  /** Der Schluessel ist an der Web-Instanz widerrufen (oder war es schon). */
  amServerWiderrufen: boolean
  meldung: string
}

/** Trennt: widerruft am Server, loescht auf dem Geraet — auch wenn der Server nicht antwortet. */
export async function trennen(): Promise<TrennErgebnis> {
  const bruecke = sichereBruecke()
  let v: Awaited<ReturnType<typeof leseVerbindung>>
  try {
    v = await leseVerbindung(bruecke)
  } catch {
    await bruecke.ablageLoeschen()
    vergissVerbundeneLibraries()
    return {
      amServerWiderrufen: false,
      meldung: 'Die gespeicherte Verbindung war unlesbar und ist gelöscht. Falls das Gerät an der Web-Instanz noch steht, bitte dort trennen.',
    }
  }
  if (!v) return { amServerWiderrufen: true, meldung: 'Diese App war mit keiner Web-Instanz verbunden.' }
  const ergebnis = await fernAufrufMit(v, 'geraet.trennen')
  await bruecke.ablageLoeschen()
  vergissVerbundeneLibraries()
  console.info('[Verbindung] Geraet getrennt', { adresse: v.adresse, kennung: v.kennung, amServer: ergebnis.ok })
  if (ergebnis.ok || ergebnis.grund === 'abgelehnt') {
    return { amServerWiderrufen: true, meldung: `Getrennt von ${v.adresse}.` }
  }
  return {
    amServerWiderrufen: false,
    meldung:
      `Auf diesem Gerät getrennt. Die Web-Instanz ${v.adresse} war nicht erreichbar; dort steht das Gerät ` +
      `„${v.geraetName}“ noch unter „Mein Konto → Verbundene Geräte“. Bitte dort trennen.`,
  }
}
