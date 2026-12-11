/**
 * @fileoverview Jede Antwort der Bruecke sagt, wo sie entstand (Welle H6, B3).
 *
 * `ausgefuehrtAuf` ist `"web"` oder `{ geraet, kennung }`. Es steht immer in
 * `_meta` des Ergebnisses; bei einer Antwort, die ein JSON-Objekt ist, auch
 * als Feld darin (das liest der Agent). Listen und Klartext bleiben in ihrer
 * Form. Fehler eines Geraets tragen den Ort zusaetzlich im Text, damit kein
 * Fehler eines Rechners als Fehler der Web-Instanz gelesen wird.
 */

export type AusgefuehrtAuf = 'web' | { geraet: string; kennung: string }

/** Ein Werkzeug-Ergebnis in der Form, die das SDK liefert (`CallToolResult`). */
export interface WerkzeugErgebnis {
  content: Array<{ type: string; text?: string; [k: string]: unknown }>
  isError?: boolean
  _meta?: Record<string, unknown>
  [k: string]: unknown
}

export function istWerkzeugErgebnis(roh: unknown): roh is WerkzeugErgebnis {
  return roh !== null && typeof roh === 'object' && Array.isArray((roh as { content?: unknown }).content)
}

function alsObjekt(text: string): Record<string, unknown> | null {
  try {
    const roh: unknown = JSON.parse(text)
    return roh !== null && typeof roh === 'object' && !Array.isArray(roh) ? (roh as Record<string, unknown>) : null
  } catch {
    // Klartext-Antwort: bleibt, wie sie ist; der Ort steht in `_meta`.
    return null
  }
}

export function ortAlsText(ort: AusgefuehrtAuf): string {
  return ort === 'web' ? 'web' : `Gerät „${ort.geraet}“ (${ort.kennung})`
}

export function mitAusgefuehrtAuf(ergebnis: WerkzeugErgebnis, ort: AusgefuehrtAuf): WerkzeugErgebnis {
  const meta = { ...(ergebnis._meta ?? {}), ausgefuehrtAuf: ort }
  const [erstes, ...rest] = ergebnis.content
  if (ergebnis.content.length !== 1 || erstes.type !== 'text' || typeof erstes.text !== 'string') {
    return { ...ergebnis, _meta: meta }
  }
  if (ergebnis.isError) {
    const text = ort === 'web' ? erstes.text : `${erstes.text} [ausgefuehrtAuf: ${ortAlsText(ort)}]`
    return { ...ergebnis, content: [{ ...erstes, text }, ...rest], _meta: meta }
  }
  const objekt = alsObjekt(erstes.text)
  if (!objekt) return { ...ergebnis, _meta: meta }
  const text = JSON.stringify({ ...objekt, ausgefuehrtAuf: ort }, null, 2)
  return { ...ergebnis, content: [{ ...erstes, text }], _meta: meta }
}
