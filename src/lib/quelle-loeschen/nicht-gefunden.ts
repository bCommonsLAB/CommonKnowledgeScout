/**
 * @fileoverview Wann gilt eine Quelle als weg? Nur, wenn der Speicher es
 * ausdruecklich sagt UND seine Aussage fuer diese Kennung etwas wert ist.
 * Ein Verstoss gegen die Ordnergrenze (storage-contracts §11) heisst nie „weg“:
 * Die Datei kann ausserhalb des Library-Ordners weiter da sein.
 *
 * @module quelle-loeschen
 */
import { LibraryGrenzeFehler } from '@/lib/storage/library-grenze'
import { relativerPfadAusKennung } from '@/lib/storage/pfad-kennung'
import type { StorageItem, StorageProvider } from '@/lib/storage/types'

const NICHT_DA = new Set(['NOT_FOUND', 'FILE_NOT_FOUND', 'ENOENT'])

/** Nur die eindeutigen Antworten der Provider; Meldungstexte zaehlen nicht. */
export function istNichtGefunden(error: unknown): boolean {
  if (error instanceof LibraryGrenzeFehler) return false
  const { code, status } = (error ?? {}) as { code?: unknown; status?: unknown }
  return status === 404 || (typeof code === 'string' && NICHT_DA.has(code))
}

const istPfadKennung = (id: string): boolean => relativerPfadAusKennung(id) !== null

/**
 * Stammt die Kennung aus einem Speicher, der Kennungen aus Pfaden bildet,
 * waehrend dieser es nicht tut? Dann sagt „nicht gefunden“ nichts: Dieselbe
 * Datei traegt hier eine andere Kennung.
 */
export function istKennungAndererBauart(sourceId: string, wurzel: readonly StorageItem[]): boolean {
  return istPfadKennung(sourceId) && !wurzel.some((w) => istPfadKennung(w.id))
}

/**
 * Gegenprobe: Findet der Speicher ein Element, das er eben selbst aufgelistet
 * hat? Wenn nicht (z. B. Ordner aus einem fremden Laufwerk), ist auch sein
 * „nicht gefunden“ wertlos. Wirft dann.
 */
export async function verlangeVerlaesslicheAntwort(provider: Pick<StorageProvider, 'getItemById'>, wurzel: readonly StorageItem[]): Promise<void> {
  try {
    await provider.getItemById(wurzel[0].id)
  } catch (error) {
    throw new Error(`Der Speicher findet auch vorhandene Dateien nicht (${error instanceof Error ? error.message : String(error)})`)
  }
}
