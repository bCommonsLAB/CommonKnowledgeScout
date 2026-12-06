/**
 * @fileoverview Markdown-Bericht fuer Test A (Template-Transformation lokal gegen Referenz).
 *
 * Oben die Uebersicht je Modell, darunter je Quelle die Felder nebeneinander:
 * die Zahlen sagen, wo es abweicht, die Gegenueberstellung, ob es schlechter ist.
 */

import type { OllamaMessung } from '@/lib/lokal-modelle/ollama-client'
import type { FeldVergleich, VergleichsSumme } from '@/lib/lokal-modelle/feld-vergleich'
import type { StichprobeA } from '@/lib/lokal-modelle/stichprobe'

export interface LaufEinstellungenA {
  kontext: number
  reserve: number
  format: 'schema' | 'json'
  temperatur: number
  ollama: string
  denken: boolean | undefined
}

export interface ErgebnisA {
  modell: string
  sourceId: string
  sourceName: string
  geschaetzteToken: number
  status: 'ok' | 'zu_lang' | 'abgeschnitten' | 'kein_json' | 'fehler'
  messung?: OllamaMessung
  vergleiche?: FeldVergleich[]
  summe?: VergleichsSumme
  rohantwort?: string
  fehler?: string
}

const EINORDNUNG_TEXT: Record<FeldVergleich['einordnung'], string> = {
  beide_leer: 'beide leer',
  fehlt: 'fehlt lokal',
  zusaetzlich: 'nur lokal',
  verglichen: 'verglichen',
}

function prozent(x: number | null | undefined): string {
  return x === null || x === undefined ? '–' : `${Math.round(x * 100)} %`
}

function median(werte: number[]): number | null {
  if (werte.length === 0) return null
  const s = [...werte].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

function mittel(werte: Array<number | null>): number | null {
  const da = werte.filter((x): x is number => x !== null)
  return da.length === 0 ? null : da.reduce((s, x) => s + x, 0) / da.length
}

function zelle(s: string, max = 140): string {
  const kurz = s.length > max ? `${s.slice(0, max)} …` : s
  return kurz.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
}

function uebersicht(modelle: string[], ergebnisse: ErgebnisA[]): string[] {
  const z = [
    '| Modell | ok | zu lang | abgeschnitten | kein JSON | Fehler | Abdeckung | kurze Felder gleich | Listen-Nähe | Text-Nähe | Dauer je Quelle (Median) | Token/s | erstes Laden |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
  ]
  for (const modell of modelle) {
    const e = ergebnisse.filter((x) => x.modell === modell)
    const ok = e.filter((x) => x.status === 'ok')
    const zahl = (st: ErgebnisA['status']) => e.filter((x) => x.status === st).length
    const dauer = median(ok.map((x) => x.messung?.dauerMs ?? 0))
    const tps = median(ok.map((x) => x.messung?.tokenProSekunde ?? 0))
    const laden = e.find((x) => x.messung)?.messung?.ladenMs
    z.push(
      `| ${modell} | ${ok.length} | ${zahl('zu_lang')} | ${zahl('abgeschnitten')} | ${zahl('kein_json')} | ${zahl('fehler')} | ` +
        `${prozent(mittel(ok.map((x) => x.summe?.abdeckung ?? null)))} | ${prozent(mittel(ok.map((x) => x.summe?.kurzGleich ?? null)))} | ` +
        `${prozent(mittel(ok.map((x) => x.summe?.listenNaehe ?? null)))} | ${prozent(mittel(ok.map((x) => x.summe?.textNaehe ?? null)))} | ` +
        `${dauer === null ? '–' : `${Math.round(dauer / 1000)} s`} | ${tps ?? '–'} | ${laden === undefined ? '–' : `${Math.round(laden / 1000)} s`} |`,
    )
  }
  return z
}

function detail(e: ErgebnisA): string[] {
  const z = [`#### ${e.modell}`, '']
  if (e.status === 'zu_lang') return [...z, `Nicht geschickt: geschätzt ~${e.geschaetzteToken} Token Eingabe, zu viel für das Kontextfenster.`, '']
  if (e.status === 'abgeschnitten') return [...z, `Abgeschnitten: ${e.messung?.eingabeToken} Token Eingabe + ${e.messung?.ausgabeToken} Token Antwort (inkl. Denken) füllten das Fenster.`, '']
  if (e.status === 'fehler') return [...z, `Fehler: ${zelle(e.fehler ?? '', 400)}`, '']
  if (e.status === 'kein_json') return [...z, 'Kein gültiges JSON. Anfang der Antwort:', '', '```', (e.rohantwort ?? '').slice(0, 600), '```', '']
  z.push('| Feld | Einordnung | Nähe | lokal | Referenz |', '|---|---|---|---|---|')
  for (const v of e.vergleiche ?? []) {
    z.push(`| ${v.feld} | ${EINORDNUNG_TEXT[v.einordnung]} | ${v.naehe === undefined ? '–' : prozent(v.naehe)} | ${zelle(v.lokal)} | ${zelle(v.referenz)} |`)
  }
  z.push('')
  return z
}

export function berichtA(stichprobe: StichprobeA, modelle: string[], einst: LaufEinstellungenA, ergebnisse: ErgebnisA[]): string {
  const modellDerReferenz = (f: StichprobeA['faelle'][number]) =>
    f.referenzModell ?? (typeof f.referenz.llm_model === 'string' ? f.referenz.llm_model : 'nicht vermerkt')
  const referenzModelle = [...new Set(stichprobe.faelle.map(modellDerReferenz))]
  const z: string[] = [
    `# Test A: Template-Transformation lokal (${new Date().toISOString().slice(0, 10)})`,
    '',
    `- Vorlage: ${stichprobe.vorlage.name}, Sprache ${stichprobe.sprache}, ${stichprobe.faelle.length} Quellen`,
    `- Referenz: gespeichertes Ergebnis des Secretary Service, Modell ${referenzModelle.join(', ')}`,
    `- Kontextfenster ${einst.kontext} Token, Reserve für die Antwort ${einst.reserve}, Format ${einst.format === 'schema' ? 'JSON-Schema' : 'JSON-Modus'}, Temperatur ${einst.temperatur}, Denkmodus ${einst.denken === undefined ? 'Vorgabe des Modells' : einst.denken ? 'an' : 'aus'}`,
    '',
    '## Übersicht',
    '',
    ...uebersicht(modelle, ergebnisse),
    '',
    'Lesart: **Abdeckung** = Anteil der Felder, die die Referenz füllt und das lokale Modell ebenfalls. ' +
      '**Kurze Felder gleich** = Klassifizierung, Datum, Titel u. Ä. wortgleich. **Listen-Nähe** = Überschneidung der Einträge. ' +
      '**Text-Nähe** = gemeinsame Wörter langer Texte; sie sagt nichts über Stil oder Richtigkeit. Die Dauer enthält beim ersten Aufruf das Laden des Modells.',
    '',
    '## Je Quelle',
    '',
  ]
  for (const fall of stichprobe.faelle) {
    z.push(`### ${fall.sourceName}`, '', `${fall.text.length} Zeichen Text`, '')
    for (const e of ergebnisse.filter((x) => x.sourceId === fall.sourceId)) z.push(...detail(e))
  }
  return z.join('\n')
}
