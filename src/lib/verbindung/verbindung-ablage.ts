/**
 * @fileoverview Die gespeicherte Verbindung des Geraets (Welle O4).
 *
 * Eine Datei im Datenordner der App, verschluesselt ueber die Bruecke
 * (`safeStorage`). Inhalt: Adresse, Kennung, Geraetename, Schluessel,
 * Zeitpunkt. Der Schluessel verlaesst diese Datei nur in Richtung der
 * Web-Instanz (`fern-client.ts`), nie in Richtung Oberflaeche oder Protokoll.
 */
import 'server-only'
import type { GeraeteBruecke } from './geraete-bruecke'

export interface GespeicherteVerbindung {
  fassung: 1
  adresse: string
  kennung: string
  geraetName: string
  schluessel: string
  verbundenAm: string
}

function istText(wert: unknown): wert is string {
  return typeof wert === 'string' && wert !== ''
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
  return roh as GespeicherteVerbindung
}

export async function schreibeVerbindung(bruecke: GeraeteBruecke, verbindung: GespeicherteVerbindung): Promise<void> {
  await bruecke.ablageSchreiben(JSON.stringify(verbindung))
}
