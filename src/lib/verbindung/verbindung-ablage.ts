/**
 * @fileoverview Die gespeicherte Verbindung des Geraets (Welle O4, H2).
 *
 * Eine Datei im Datenordner der App, verschluesselt ueber die Bruecke
 * (`safeStorage`). Inhalt: Adresse, Kennung, Geraetename, Schluessel,
 * Zeitpunkt. Der Schluessel verlaesst diese Datei nur in Richtung der
 * Web-Instanz (`fern-client.ts`), nie in Richtung Oberflaeche oder Protokoll.
 *
 * Seit H2 auch die Libraries dieser Verbindung (`libraries`): welche Kennung
 * an der Web-Instanz liegt, damit die App den Datenort nach einem Neustart
 * ohne Abruf kennt, dazu der Steckbrief nach dem ersten Oeffnen. Warum hier
 * und nicht in der lokalen Datenbank: Die Liste gehoert zur Verbindung, nicht
 * zu den Daten dieses Geraets. Trennen loescht beides in einem Schritt, die
 * lokale Datenbank bleibt frei von Spuren einer fremden Instanz (ADR 0015:
 * sie entsteht aus dem Ordner), und Namen und Einstellungen fremder
 * Libraries liegen verschluesselt wie der Schluessel.
 *
 * Seit T2 (08.12.2026) auch ein von Hand eingetragener eigener Secretary
 * (`secretary.hand`, `secretary-hand.ts`). Den Secretary der Web-Instanz
 * kennt das Geraet nicht: Dafuer holt es je Auftrag ein Ticket (E10).
 * Trennen loescht den Eintrag mit der Datei.
 */
import 'server-only'
import { FERN_ROLLEN, type FernRolle } from '@/lib/geraete/fern-typen'
import type { GeraeteBruecke } from './geraete-bruecke'

/** Eine Library der Verbindung, wie die App sie sich merkt. */
export interface GemerkteLibrary {
  id: string
  label: string
  rolle: FernRolle
  /** Dieselbe Kennung lag beim Abruf auch in der Datenbank dieses Geraets. */
  auchAufDiesemGeraet: boolean
  /** Steckbrief (Sicht des Browsers, ohne Geheimnisse) nach dem ersten Oeffnen. */
  steckbrief?: Record<string, unknown>
}

/** Eigener Secretary dieses Geraets, von Hand eingetragen (T2, aus PR #598). */
export interface EingetragenerSecretary {
  adresse: string
  schluessel: string
  eingetragenAm: string
}

export interface SecretaryAblage {
  hand?: EingetragenerSecretary
}

export interface GespeicherteVerbindung {
  fassung: 1
  adresse: string
  kennung: string
  geraetName: string
  schluessel: string
  verbundenAm: string
  /** Fehlt, solange die Liste nie abgerufen wurde (Stand O4). */
  libraries?: GemerkteLibrary[]
  /** Fehlt, solange kein eigener Secretary eingetragen ist (Stand vor T2). */
  secretary?: SecretaryAblage
}

function istText(wert: unknown): wert is string {
  return typeof wert === 'string' && wert !== ''
}

function istGemerkteLibrary(roh: unknown): roh is GemerkteLibrary {
  if (roh === null || typeof roh !== 'object') return false
  const { id, label, rolle, auchAufDiesemGeraet, steckbrief } = roh as Record<string, unknown>
  return istText(id) && typeof label === 'string' && FERN_ROLLEN.includes(rolle as FernRolle)
    && typeof auchAufDiesemGeraet === 'boolean'
    && (steckbrief === undefined || (steckbrief !== null && typeof steckbrief === 'object' && !Array.isArray(steckbrief)))
}

function istSecretaryAblage(roh: unknown): roh is SecretaryAblage {
  if (roh === null || typeof roh !== 'object' || Array.isArray(roh)) return false
  const { hand } = roh as Record<string, unknown>
  if (hand === undefined) return true
  if (hand === null || typeof hand !== 'object') return false
  const h = hand as Record<string, unknown>
  return istText(h.adresse) && istText(h.schluessel) && istText(h.eingetragenAm)
}

/** Liest die Ablage; ein unlesbarer Inhalt ist ein Fehler, kein „nicht verbunden“. */
export async function leseVerbindung(bruecke: GeraeteBruecke): Promise<GespeicherteVerbindung | null> {
  const inhalt = await bruecke.ablageLesen()
  if (inhalt === null) return null
  let roh: Partial<GespeicherteVerbindung>
  try {
    roh = JSON.parse(inhalt) as Partial<GespeicherteVerbindung>
  } catch {
    throw new Error('Die gespeicherte Verbindung ist unlesbar. Bitte trennen und neu verbinden.')
  }
  if (roh.fassung !== 1 || ![roh.adresse, roh.kennung, roh.geraetName, roh.schluessel, roh.verbundenAm].every(istText)) {
    throw new Error('Die gespeicherte Verbindung ist unvollständig. Bitte trennen und neu verbinden.')
  }
  if (roh.libraries !== undefined && (!Array.isArray(roh.libraries) || !roh.libraries.every(istGemerkteLibrary))) {
    throw new Error('Die gemerkten Libraries der Verbindung sind beschädigt. Bitte trennen und neu verbinden.')
  }
  if (roh.secretary !== undefined && !istSecretaryAblage(roh.secretary)) {
    throw new Error('Der eingetragene eigene Secretary ist beschädigt. Bitte trennen und neu verbinden.')
  }
  return roh as GespeicherteVerbindung
}

export async function schreibeVerbindung(bruecke: GeraeteBruecke, verbindung: GespeicherteVerbindung): Promise<void> {
  await bruecke.ablageSchreiben(JSON.stringify(verbindung))
}
