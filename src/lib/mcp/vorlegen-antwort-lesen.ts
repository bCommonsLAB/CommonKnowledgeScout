/**
 * @fileoverview Vorgelegte Antwort lesen: inline oder aus einer Datei der Library.
 *
 * @description
 * `antwortPfad` ist der sparsame Weg fuer Buecher: Der Agent schreibt die
 * Antwort lokal als JSON-Datei in den Library-Ordner, der Server liest sie
 * ueber den Storage-Provider — sie muss nicht als Werkzeug-Argument ueber
 * die Bruecke ausgeschrieben werden. Genau eines von beiden; beides oder
 * keines ist ein Fehler.
 *
 * @module mcp
 */

import type { StorageProvider } from '@/lib/storage/types'
import { resolveItemByPath } from './resolve-folder'

/** Obergrenze der vorgelegten Antwort (JSON-Text). */
export const MAX_ANTWORT_ZEICHEN = 2_000_000

/** Liest die Antwort inline oder aus einer Datei der Library; genau eines von beiden. */
export async function leseAntwortText(provider: StorageProvider, antwort: unknown, antwortPfad: string | undefined): Promise<string> {
  if ((antwort === undefined) === (antwortPfad === undefined)) {
    throw new Error('Genau eines angeben: antwort (inline) ODER antwortPfad (JSON-Datei in der Library).')
  }
  let text: string
  if (antwortPfad !== undefined) {
    const datei = await resolveItemByPath(provider, antwortPfad, 'file')
    text = await (await provider.getBinary(datei.id)).blob.text()
  } else {
    text = typeof antwort === 'string' ? antwort : JSON.stringify(antwort)
  }
  if (!text.trim()) throw new Error('Die vorgelegte Antwort ist leer.')
  if (text.length > MAX_ANTWORT_ZEICHEN) throw new Error(`Die vorgelegte Antwort ist ${text.length} Zeichen lang; höchstens ${MAX_ANTWORT_ZEICHEN}.`)
  return text
}
