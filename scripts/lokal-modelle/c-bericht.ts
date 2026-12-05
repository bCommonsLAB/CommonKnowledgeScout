/**
 * @fileoverview Markdown-Bericht fuer Test C (Suche und Antworten mit lokalen Modellen).
 *
 * Teil 1 vergleicht die Suche (lokales Einbettungsmodell gegen das der
 * Library), Teil 2 die Antworten je Sprachmodell mit der Golden-Set-Pruefung.
 * Die Golden-Set-Tabelle ist dieselbe wie im Lauf mit `scripts/golden-set-run.ts`
 * und laesst sich daneben legen.
 */

import { baueBericht, berichtAlsMarkdown, erwarteteWerteDerFrage, type GoldenSetLaufEintrag } from '@/lib/chat/golden-set/bericht'
import type { GoldenSetFrage } from '@/lib/chat/golden-set/schema'
import type { Trefferquote } from '@/lib/lokal-modelle/vektorsuche'
import type { StichprobeC } from '@/lib/lokal-modelle/stichprobe'
import type { AntwortErgebnis } from './c-antwort'
import type { LokaleEinbettung } from './c-einbettung'

export const K_WERTE = [10, 20, 40] as const

export interface SuchErgebnis {
  frageId: string
  lokal: Trefferquote[]
  referenz?: Trefferquote[]
}

interface BerichtArgs {
  stichprobe: StichprobeC
  fragen: GoldenSetFrage[]
  einbettModell: string
  einbettung: LokaleEinbettung
  suche: SuchErgebnis[]
  antworten: Record<string, Array<{ frageId: string } & AntwortErgebnis>>
  einst: { kontext: number; reserve: number; temperatur: number; antwortlaenge: string; denken: boolean | undefined }
}

const prozent = (x: number) => `${Math.round(x * 100)} %`
const quoteZelle = (q: Trefferquote) => `${q.gefunden}/${q.erwartet}`

function median(werte: number[]): number | null {
  if (werte.length === 0) return null
  const s = [...werte].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

function mittelQuote(liste: Trefferquote[][], i: number): string {
  if (liste.length === 0) return '–'
  return prozent(liste.reduce((s, q) => s + q[i].quote, 0) / liste.length)
}

function suchTeil(a: BerichtArgs): string[] {
  const ref = a.stichprobe.referenzEinbettung.modell
  const mitRef = a.suche.every((s) => s.referenz)
  const kopf = K_WERTE.map((k) => `lokal @${k}`).concat(mitRef ? K_WERTE.map((k) => `${ref} @${k}`) : [])
  const z = [
    '## 1. Suche',
    '',
    `Anteil der erwarteten Dokumente unter den besten K Abschnitten. Lokal: ${a.einbettModell} (${a.einbettung.dimension} Dimensionen). ` +
      (mitRef ? `Referenz: ${ref}, gleiche exakte Suche über die gespeicherten Vektoren.` : 'Ohne Referenz exportiert.'),
    '',
    `| Frage | ${kopf.join(' | ')} |`,
    `|---|${kopf.map(() => '---').join('|')}|`,
  ]
  for (const s of a.suche) {
    const zellen = s.lokal.map(quoteZelle).concat(mitRef && s.referenz ? s.referenz.map(quoteZelle) : [])
    z.push(`| ${s.frageId} | ${zellen.join(' | ')} |`)
  }
  const lokalMittel = K_WERTE.map((_, i) => mittelQuote(a.suche.map((s) => s.lokal), i))
  const refMittel = mitRef ? K_WERTE.map((_, i) => mittelQuote(a.suche.map((s) => s.referenz ?? []), i)) : []
  z.push(`| **Mittel** | ${lokalMittel.concat(refMittel).join(' | ')} |`, '')
  const n = a.stichprobe.abschnitte.length
  if (!a.einbettung.ausSpeicher && a.einbettung.dauerMs > 0) {
    const proSek = n / (a.einbettung.dauerMs / 1000)
    z.push(`Einbetten: ${n} Abschnitte in ${Math.round(a.einbettung.dauerMs / 1000)} s (${proSek.toFixed(1)} je Sekunde; 10.000 Abschnitte ≈ ${Math.round(10000 / proSek / 60)} min).`, '')
  }
  return z
}

function modellTeil(a: BerichtArgs, modell: string, liste: Array<{ frageId: string } & AntwortErgebnis>): string[] {
  const ok = liste.filter((r) => r.status === 'ok')
  const zahl = (st: AntwortErgebnis['status']) => liste.filter((r) => r.status === st).length
  const dauer = median(ok.map((r) => r.messung?.dauerMs ?? 0))
  const tps = median(ok.map((r) => r.messung?.tokenProSekunde ?? 0))
  const z = [
    `### ${modell}`,
    '',
    '| beantwortet | abgeschnitten | kein gültiges JSON | Fehler | Abschnitte im Prompt (Median) | Dokumente im Prompt (Median) | Dauer je Frage (Median) | Token/s |',
    '|---|---|---|---|---|---|---|---|',
    `| ${ok.length}/${liste.length} | ${zahl('abgeschnitten')} | ${zahl('kein_json')} | ${zahl('fehler')} | ${median(liste.map((r) => r.quellenImPrompt)) ?? '–'} | ` +
      `${median(liste.map((r) => r.dokumenteImPrompt)) ?? '–'} | ${dauer === null ? '–' : `${Math.round(dauer / 1000)} s`} | ${tps ?? '–'} |`,
    '',
  ]
  const eintraege: GoldenSetLaufEintrag[] = ok.map((r) => ({
    ergebnis: r.ergebnis as NonNullable<AntwortErgebnis['ergebnis']>,
    erwarteteWerte: erwarteteWerteDerFrage(a.stichprobe.set, r.frageId),
  }))
  if (eintraege.length > 0) {
    z.push(berichtAlsMarkdown(baueBericht(eintraege), `Golden-Set, ${modell} (nur beantwortete Fragen)`), '')
  }
  z.push('Je Frage:', '')
  for (const r of liste) {
    const d = r.ergebnis?.deterministisch
    if (!d) {
      z.push(`- **${r.frageId}**: ${r.status}${r.fehler ? ` — ${r.fehler.slice(0, 200).replace(/\n/g, ' ')}` : ''}`)
      continue
    }
    const teile = [
      d.bestanden ? 'bestanden' : 'nicht bestanden',
      d.dokumente.fehlend.length > 0 ? `fehlend: ${d.dokumente.fehlend.join(', ')}` : 'alle Dokumente zitiert',
      ...(d.labels.some((l) => !l.genannt) ? [`Labels fehlen: ${d.labels.filter((l) => !l.genannt).map((l) => l.label).join(', ')}`] : []),
      ...(d.verstoesse.length > 0 ? [`${d.verstoesse.length} Verstöße`] : []),
    ]
    z.push(`- **${r.frageId}**: ${teile.join('; ')}`, `  > ${(r.ergebnis?.antwort ?? '').slice(0, 500).replace(/\n+/g, ' ')}`)
  }
  z.push('')
  return z
}

export function berichtC(a: BerichtArgs): string {
  const dokumente = new Set(a.stichprobe.abschnitte.map((q) => q.fileId)).size
  const z = [
    `# Test C: Chatten lokal (${new Date().toISOString().slice(0, 10)})`,
    '',
    `- Library ${a.stichprobe.libraryId}: ${a.stichprobe.abschnitte.length} Abschnitte aus ${dokumente} Dokumenten, ${a.fragen.length} Fragen`,
    `- Kontextfenster ${a.einst.kontext} Token, Reserve für die Antwort ${a.einst.reserve}, Antwortlänge ${a.einst.antwortlaenge}, Temperatur ${a.einst.temperatur}, Denkmodus ${a.einst.denken === undefined ? 'Vorgabe des Modells' : a.einst.denken ? 'an' : 'aus'}`,
    '- Unterschiede zum Chat der App: keine Nachbar-Abschnitte und kein Kapitel-Boost; Quellen nur so viele, wie ins Kontextfenster passen ' +
      '(die App legt bis zu 180.000 Zeichen vor); Antwort über JSON-Schema statt JSON-Modus.',
    '',
    ...suchTeil(a),
  ]
  const modelle = Object.keys(a.antworten)
  if (modelle.length > 0) {
    z.push('## 2. Antworten', '', 'Prüfung wie im Golden-Set-Lauf, nur die deterministische Ebene (ohne Richter-Modell).', '')
    for (const m of modelle) z.push(...modellTeil(a, m, a.antworten[m]))
  }
  return z.join('\n')
}
