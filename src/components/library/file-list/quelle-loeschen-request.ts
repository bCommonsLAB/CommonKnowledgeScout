import type { StorageItem } from '@/lib/storage/types'
import { isMongoShadowTwinId } from '@/lib/shadow-twin/mongo-shadow-twin-id'

export interface LoeschAntwort {
  /** Was nicht entfernt werden konnte; leer = alles weg. */
  uebrig: Array<{ name?: string; was: string; grund: string }>
  hinweise: string[]
}

/** Loescht eine Datei oder einen Ordner samt Twin, Index-Eintrag und Medien (Server-Route). */
export async function loescheQuelleRequest(libraryId: string, itemId: string): Promise<LoeschAntwort> {
  const res = await fetch(`/api/library/${encodeURIComponent(libraryId)}/quellen/loeschen`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itemId }),
  })
  const json = (await res.json().catch(() => ({}))) as { error?: string; ergebnis?: LoeschAntwort }
  if (!res.ok || !json.ergebnis) throw new Error(json.error || `HTTP ${res.status}`)
  return json.ergebnis
}

/**
 * Begleitdateien, die als eigene Dateien NEBEN der Quelle liegen (Altbestand).
 * Was im Twin-Ordner oder nur in der Datenbank liegt, entfernt die Server-Route.
 */
export function begleitdateienDaneben(quelle: StorageItem, begleiter: ReadonlyArray<StorageItem | undefined>): StorageItem[] {
  const daneben = begleiter.filter((b): b is StorageItem =>
    b !== undefined && b.id !== quelle.id && b.parentId === quelle.parentId && !isMongoShadowTwinId(b.id))
  return [...new Map(daneben.map((b) => [b.id, b])).values()]
}

/** Hinweise aller Antworten, jeder einmal (z. B. Sammeldateien mit dem Text der Quelle). */
export const loeschHinweise = (antworten: readonly LoeschAntwort[]): string[] => [...new Set(antworten.flatMap((a) => a.hinweise))]

/** Meldung fuer die Person, wenn etwas uebrig blieb; sonst null. */
export function restMeldung(antworten: readonly LoeschAntwort[]): string | null {
  const uebrig = antworten.flatMap((a) => a.uebrig.map((u) => `${u.name ? `${u.name}, ` : ''}${u.was}: ${u.grund}`))
  if (uebrig.length === 0) return null
  const rest = uebrig.length > 3 ? ` … und ${uebrig.length - 3} weitere` : ''
  return `Nicht entfernt: ${uebrig.slice(0, 3).join(' | ')}${rest}`
}
