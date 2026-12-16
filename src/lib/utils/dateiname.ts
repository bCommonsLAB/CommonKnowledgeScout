/**
 * @fileoverview Dateiname in Stamm und Endung zerlegen; Endung beim Umbenennen schuetzen.
 *
 * @description
 * Im Archiv darf Umbenennen nur den Namen aendern, nie den Dateityp (Befund
 * 16.12.2026: Endung aus Versehen mit umbenannt). Die Oberflaeche bearbeitet
 * deshalb nur den Stamm, der Familien-Umzug lehnt eine geaenderte Endung ab.
 * Ohne `path`, damit Browser- und Server-Code dieselbe Zerlegung nutzen.
 *
 * @module utils
 */

export interface DateinameTeile {
  /** Name ohne Endung, z. B. `Bericht` bei `Bericht.pdf`. */
  stamm: string
  /** Endung MIT Punkt (`.pdf`) oder leer, wenn die Datei keine hat. */
  endung: string
}

/**
 * Zerlegt wie `path.parse`: Endung ist alles ab dem LETZTEN Punkt; ein Punkt
 * am Anfang (`.env`) oder am Ende (`name.`) zaehlt nicht als Endung.
 */
export function teileDateiname(name: string): DateinameTeile {
  const punkt = name.lastIndexOf('.')
  if (punkt <= 0 || punkt === name.length - 1) return { stamm: name, endung: '' }
  return { stamm: name.slice(0, punkt), endung: name.slice(punkt) }
}

/**
 * Wirft, wenn `neuerName` eine andere Endung traegt als `alterName`.
 * Gross-/Kleinschreibung der Endung darf sich aendern (`.PDF` → `.pdf`).
 */
export function pruefeEndungUnveraendert(alterName: string, neuerName: string): void {
  const alt = teileDateiname(alterName).endung
  const neu = teileDateiname(neuerName).endung
  if (alt.toLowerCase() === neu.toLowerCase()) return
  const beschreibe = (e: string) => (e ? `"${e}"` : 'keine Endung')
  throw new Error(
    `Umbenennen darf den Dateityp nicht aendern: "${alterName}" hat ${beschreibe(alt)}, ` +
      `"${neuerName}" haette ${beschreibe(neu)}. Nur den Namen vor der Endung aendern.`,
  )
}
