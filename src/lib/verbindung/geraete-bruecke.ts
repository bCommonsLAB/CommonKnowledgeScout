/**
 * @fileoverview Dienste des Gastgebers fuer das Verbinden (Welle O4).
 *
 * Der Next-Server der Desktop-App laeuft im Hauptprozess von Electron
 * (`next-electron-rsc`). `electron/geraete-bruecke.js` legt dort vor dem Start
 * des Servers ein Objekt unter `globalThis.__ksGeraeteBruecke` ab: eine
 * verschluesselte Ablage (Schluesselbund des Betriebssystems) und das
 * Anmelde-Fenster. Fehlt es (Server, Development ohne Electron), kann diese
 * Instanz sich nicht verbinden und sagt das.
 *
 * Diese Datei kennt Electron nicht; sie beschreibt nur, was der Gastgeber
 * anbieten muss.
 */
import 'server-only'

export const BRUECKE_SCHLUESSEL = '__ksGeraeteBruecke'

export interface GeraeteBruecke {
  /** Kann der Schluesselbund des Systems verschluesselt ablegen? */
  ablageSicher(): boolean
  /** Entschluesselter Inhalt der Ablage oder `null`, wenn leer. */
  ablageLesen(): Promise<string | null>
  ablageSchreiben(inhalt: string): Promise<void>
  ablageLoeschen(): Promise<void>
  /**
   * Oeffnet ein eigenes Fenster (eigene, fluechtige Sitzung) auf `startAdresse`
   * und liefert die Adresse, sobald das Fenster `rueckAdresse` erreicht.
   * Wirft, wenn die Person das Fenster schliesst.
   */
  anmeldeFenster(startAdresse: string, rueckAdresse: string): Promise<string>
  /**
   * Ordner-Dialog des Systems (Welle H3b); `null`, wenn die Person abbricht.
   * Nicht in `METHODEN`: Die Ablage geht auch ohne; wer einen Ordner waehlen
   * will, fragt `ordnerDialog` und bekommt sonst einen lauten Fehler.
   */
  ordnerWaehlen?(titel: string): Promise<string | null>
}

const METHODEN = ['ablageSicher', 'ablageLesen', 'ablageSchreiben', 'ablageLoeschen', 'anmeldeFenster'] as const

/** Die Bruecke des Gastgebers oder `null`; eine unvollstaendige Bruecke ist ein Fehler. */
export function holeGeraeteBruecke(): GeraeteBruecke | null {
  const roh = (globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL]
  if (roh === undefined) return null
  const fehlend = METHODEN.filter((m) => typeof (roh as Record<string, unknown>)?.[m] !== 'function')
  if (fehlend.length > 0) throw new Error(`Geräte-Brücke unvollständig, es fehlt: ${fehlend.join(', ')}`)
  return roh as GeraeteBruecke
}

/** Der Ordner-Dialog der Bruecke; ohne Bruecke oder ohne Dialog ein Fehler mit Klartext. */
export function ordnerDialog(): (titel: string) => Promise<string | null> {
  const bruecke = holeGeraeteBruecke()
  if (!bruecke) throw new Error('Einen Ordner wählt nur die Desktop-App; diese Instanz hat keinen Ordner-Dialog.')
  const waehlen = bruecke.ordnerWaehlen
  if (typeof waehlen !== 'function') throw new Error('Diese App kann keinen Ordner-Dialog öffnen (Geräte-Brücke ohne Ordnerwahl).')
  return (titel) => waehlen.call(bruecke, titel)
}
