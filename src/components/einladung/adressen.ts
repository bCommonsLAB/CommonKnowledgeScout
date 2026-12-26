/** Eingefuegten Text in Personen zerlegen: eine je Zeile, auch mit Komma, Strichpunkt oder „Name <adresse>“. */

export interface PersonZeile {
  email: string
  name: string
}

export const LEERE_ZEILE: PersonZeile = { email: '', name: '' }

/** Leer, wenn der Text nichts mit einer Adresse enthaelt. Was keine Adresse ist, bleibt als Zeile stehen und faellt auf. */
export function zerlegeAdressen(text: string): PersonZeile[] {
  if (!text.includes('@')) return []
  return text.split(/[\n\r;,\t]+/).flatMap((stueck) => {
    const mitName = /^\s*"?([^"<]*)"?\s*<([^>]*)>\s*$/.exec(stueck)
    if (mitName) return [{ email: mitName[2].trim(), name: mitName[1].trim() }]
    // Ohne spitze Klammern trennen Leerzeichen mehrere Adressen.
    const worte = stueck.trim().split(/\s+/).filter(Boolean)
    if (worte.length > 1 && worte.every((w) => w.includes('@'))) return worte.map((email) => ({ email, name: '' }))
    return worte.length > 0 ? [{ email: worte.join(' '), name: '' }] : []
  })
}

/** Setzt eingefuegte Personen ab Zeile `ab` ein; eine leere Zeile wird ersetzt. */
export function fuegeEin(zeilen: PersonZeile[], ab: number, neue: PersonZeile[]): PersonZeile[] {
  const ersetze = zeilen[ab].email.trim() === '' ? 1 : 0
  return [...zeilen.slice(0, ab + 1 - ersetze), ...neue, ...zeilen.slice(ab + 1)]
}
