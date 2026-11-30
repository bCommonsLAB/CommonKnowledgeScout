/**
 * @fileoverview Groessen und Anteile der Speicher-Sichten (Welle K6). Reine Funktionen.
 */

const EINHEITEN = ['B', 'KB', 'MB', 'GB', 'TB']

/** 1536 → „1,5 KB"; 0 bleibt „0 B" (ein leerer Wert ist hier eine Aussage). */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) throw new Error(`formatBytes: ungültige Größe "${bytes}"`)
  let wert = bytes
  let stufe = 0
  while (wert >= 1024 && stufe < EINHEITEN.length - 1) {
    wert /= 1024
    stufe += 1
  }
  const stellen = stufe === 0 || wert >= 100 ? 0 : 1
  return `${wert.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen })} ${EINHEITEN[stufe]}`
}

/** 0.1234 → „12,3 %". */
export function formatAnteil(anteil: number): string {
  return `${(anteil * 100).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`
}
