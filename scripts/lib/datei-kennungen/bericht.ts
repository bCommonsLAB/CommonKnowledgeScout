/**
 * @fileoverview Text-Bericht zu einem Vergleich (rein, ohne I/O).
 */

import type { Beispiele, Vergleich } from './vergleichen'

function beispieleZeilen(b: Beispiele, einzug: string): string[] {
  return b.beispiele.map((s) => `${einzug}- ${s}`)
}

function gruppe(titel: string, karte: Record<string, Beispiele>, zeilen: string[]): void {
  const namen = Object.keys(karte)
  if (namen.length === 0) return
  zeilen.push(titel)
  for (const name of namen) {
    zeilen.push(`  ${name}: ${karte[name].anzahl}x`, ...beispieleZeilen(karte[name], '    '))
  }
}

function einzel(titel: string, b: Beispiele, zeilen: string[]): void {
  if (b.anzahl === 0) return
  zeilen.push(`${titel}: ${b.anzahl}`, ...beispieleZeilen(b, '  '))
}

export function formatiereVergleich(v: Vergleich, labelLinks: string, labelRechts: string): string {
  const z: string[] = []
  z.push(`Links:  ${labelLinks} (${v.eintraegeLinks} Eintraege gemessen)`)
  z.push(`Rechts: ${labelRechts} (${v.eintraegeRechts} Eintraege gemessen)`)
  if (v.abgeschnittenLinks || v.abgeschnittenRechts) {
    z.push(`ACHTUNG: Messung abgeschnitten (Obergrenze erreicht) — links: ${v.abgeschnittenLinks ? 'ja' : 'nein'}, rechts: ${v.abgeschnittenRechts ? 'ja' : 'nein'}`)
  }
  z.push('', `Gleiche Kennung (gleicher Pfad): ${v.gleich}`)
  z.push(`Andere Kennung (gleicher Pfad): ${v.andereKennung}`)
  gruppe('  Abweichende Bestandteile der Kennung (eine Datei kann mehrfach zaehlen):', v.abweichend, z)
  einzel('  Kennung anders, aber kein Bestandteil erklaert es (UNGEKLAERT)', v.ungeklaert, z)
  gruppe('Bestandteile, die abweichen, aber NICHT in die Kennung eingehen:', v.nurInfo, z)
  einzel('Gleicher Pfad, aber Datei auf einer Seite und Ordner auf der anderen', v.artVerschieden, z)
  z.push('', `Nur links vorhanden: ${v.nurLinks.anzahl}`, ...beispieleZeilen(v.nurLinks, '  '))
  z.push(`Nur rechts vorhanden: ${v.nurRechts.anzahl}`, ...beispieleZeilen(v.nurRechts, '  '))
  const u = v.umgezogen
  z.push(`Umgezogen oder umbenannt (ueber Inode, Groesse, Aenderungszeit erkannt): ${u.paare}`)
  if (u.paare > 0) {
    z.push(`  davon gleiche Kennung: ${u.gleicheKennung}, andere Kennung: ${u.andereKennung}`)
    gruppe('  Abweichende Bestandteile bei diesen:', u.abweichend, z)
  }
  z.push('')
  einzel('Fehler links (nicht lesbar o. ae.)', v.fehlerLinks, z)
  einzel('Fehler rechts (nicht lesbar o. ae.)', v.fehlerRechts, z)
  einzel('Auf einer Seite gemessen, auf der anderen Fehler', v.fehlerGegenseite, z)
  if (v.fehlerLinks.anzahl + v.fehlerRechts.anzahl === 0) z.push('Fehler: keine')
  z.push('', ergebnisZeile(v))
  return z.join('\n')
}

/** Eine Zeile Fazit, damit man das Ergebnis nicht zwischen den Zaehlern suchen muss. */
export function ergebnisZeile(v: Vergleich): string {
  const offen = v.andereKennung + v.nurLinks.anzahl + v.nurRechts.anzahl + v.artVerschieden.anzahl +
    v.umgezogen.andereKennung + v.fehlerLinks.anzahl + v.fehlerRechts.anzahl + v.fehlerGegenseite.anzahl
  if (v.abgeschnittenLinks || v.abgeschnittenRechts) return 'ERGEBNIS: unvollstaendig — Obergrenze erreicht, Messung mit hoeherem --max wiederholen.'
  if (offen === 0) return `ERGEBNIS: Alle ${v.gleich} Eintraege mit gleichem Pfad haben dieselbe Kennung, nichts fehlt, keine Fehler.`
  return `ERGEBNIS: Es gibt Abweichungen (${offen} Eintraege betroffen) — siehe oben.`
}
