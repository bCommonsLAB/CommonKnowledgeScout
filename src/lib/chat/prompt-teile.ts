/**
 * Prompt-Einsicht in Teilen (Owner 02.12.2026): Was an das Sprachmodell ging,
 * so dass ein Mensch es lesen kann — die Anweisungen und die Frage im
 * Wortlaut, die Quellen und das fruehere Gespraech nur BENANNT (wie viele),
 * nicht ausgeschrieben. Die Quellen stehen an der Antwort (Belege); das
 * Gespraech gehoert der Sitzung, die es gefuehrt hat.
 *
 * Weil die Teile weder Quellen noch Gespraech enthalten, darf die Einsicht sie
 * auch zeigen, wenn die Antwort aus dem Cache einer anderen Sitzung kommt
 * (`prompt-einsicht.ts`). Pure Helper, keine Seiteneffekte.
 */

export type PromptRolle = 'system' | 'user' | 'assistant'

export type PromptTeil =
  /** Wortlaut einer Nachricht (oder eines Stuecks davon). */
  | { art: 'text'; rolle: PromptRolle; text: string }
  /** An dieser Stelle standen die Quellen im Wortlaut; Zahlen fehlen bei aelteren Eintraegen. */
  | { art: 'quellen'; textstellen?: number; dokumente?: number }
  /** An dieser Stelle standen fruehere Fragen und Antworten der Sitzung. */
  | { art: 'verlauf'; nachrichten?: number }

export interface PromptNachricht {
  role: PromptRolle
  content: string
}

/**
 * Teile aus den gesendeten Nachrichten. `kontext` ist der Quellen-Block, wie
 * er woertlich in der letzten Nachricht steht (`buildContext`). Steht er dort
 * nicht genau einmal, gibt es keine Teile (`null`) — der Aufrufer meldet das,
 * statt Quellen ungewollt auszuschreiben.
 */
export function bauePromptTeile(
  nachrichten: ReadonlyArray<PromptNachricht>,
  kontext: string,
  zahlen: { textstellen: number; dokumente: number },
): PromptTeil[] | null {
  if (nachrichten.length === 0) return null
  const letzte = nachrichten[nachrichten.length - 1]
  const teile: PromptTeil[] = []
  const davor = nachrichten.slice(0, -1)
  for (const n of davor.filter((m) => m.role === 'system')) teile.push({ art: 'text', rolle: 'system', text: n.content })
  const verlauf = davor.filter((m) => m.role !== 'system').length
  if (verlauf > 0) teile.push({ art: 'verlauf', nachrichten: verlauf })

  if (kontext === '') {
    teile.push({ art: 'text', rolle: letzte.role, text: letzte.content })
    return teile
  }
  const start = letzte.content.indexOf(kontext)
  if (start < 0 || letzte.content.indexOf(kontext, start + 1) >= 0) return null
  const vor = letzte.content.slice(0, start)
  const nach = letzte.content.slice(start + kontext.length)
  if (vor.trim() !== '') teile.push({ art: 'text', rolle: letzte.role, text: vor.trimEnd() })
  teile.push({ art: 'quellen', textstellen: zahlen.textstellen, dokumente: zahlen.dokumente })
  if (nach.trim() !== '') teile.push({ art: 'text', rolle: letzte.role, text: nach.trimStart() })
  return teile
}

const TRENNER = '\n\n---\n\n'
const QUELLEN_ANFANG = '\nSources:\n'
const QUELLEN_ENDE = '\n\nRequirements:\n'
const ROLLE_RE = /^(system|user|assistant): /

/**
 * Teile aus dem aelteren, flachen Log-Text (`rolle: inhalt`, getrennt durch
 * `---`) — NUR fuer das eigene Log des Lesers, weil der Schnitt am Text haengt
 * und nicht belegt ist. Erkennt er den Aufbau nicht, bleibt der Text ein Teil
 * im Wortlaut (wahr, aber lang) — nie ein erfundener Schnitt.
 */
export function promptTeileAusText(text: string): PromptTeil[] {
  const ganz: PromptTeil[] = [{ art: 'text', rolle: 'user', text }]
  const letzteFrage = text.lastIndexOf(`${TRENNER}user: `)
  if (!text.startsWith('system: ') || letzteFrage < 0) return ganz
  const ersterTrenner = text.indexOf(TRENNER)
  const teile: PromptTeil[] = [{ art: 'text', rolle: 'system', text: text.slice('system: '.length, ersterTrenner) }]
  if (letzteFrage > ersterTrenner) {
    const mitte = text.slice(ersterTrenner + TRENNER.length, letzteFrage)
    teile.push({ art: 'verlauf', nachrichten: mitte.split(TRENNER).filter((s) => ROLLE_RE.test(s)).length })
  }
  const frage = text.slice(letzteFrage + TRENNER.length + 'user: '.length)
  const a = frage.indexOf(QUELLEN_ANFANG)
  const e = frage.lastIndexOf(QUELLEN_ENDE)
  if (a < 0 || e < a) return [...teile, { art: 'text', rolle: 'user', text: frage }]
  const block = frage.slice(a + QUELLEN_ANFANG.length, e)
  const nummern = [...block.matchAll(/^Source \[(\d+|\?)\] /gm)].map((m) => m[1])
  teile.push({ art: 'text', rolle: 'user', text: frage.slice(0, a + QUELLEN_ANFANG.length).trimEnd() })
  teile.push(nummern.length > 0 ? { art: 'quellen', textstellen: nummern.length, dokumente: new Set(nummern).size } : { art: 'quellen' })
  teile.push({ art: 'text', rolle: 'user', text: frage.slice(e).trimStart() })
  return teile
}
