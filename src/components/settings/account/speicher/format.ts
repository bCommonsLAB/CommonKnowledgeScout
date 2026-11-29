/**
 * Anzeige-Formate der Seite „Speicher" (reine Funktionen).
 */

const EINHEITEN = ["B", "KB", "MB", "GB", "TB"]
const ZAHL = new Intl.NumberFormat("de-DE")
const EURO = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" })

/** 1536 → "1,5 KB"; 0 bleibt "0 B" (ein leerer Wert ist hier eine Aussage). */
export function formatBytes(bytes: number): string {
  let wert = bytes
  let stufe = 0
  while (wert >= 1024 && stufe < EINHEITEN.length - 1) {
    wert /= 1024
    stufe += 1
  }
  const stellen = stufe === 0 || wert >= 100 ? 0 : 1
  return `${wert.toLocaleString("de-DE", { minimumFractionDigits: stellen, maximumFractionDigits: stellen })} ${EINHEITEN[stufe]}`
}

export function formatZahl(n: number): string {
  return ZAHL.format(n)
}

/** 0.1234 → "12,3 %". */
export function formatAnteil(anteil: number): string {
  return `${(anteil * 100).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`
}

export function formatEuro(betrag: number): string {
  return EURO.format(betrag)
}
