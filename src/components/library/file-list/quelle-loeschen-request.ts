import type { StorageItem } from '@/lib/storage/types'
import { isMongoShadowTwinId } from '@/lib/shadow-twin/mongo-shadow-twin-id'
import type { SpurArt, SpurenVorschau, SpurenZahl, SpurUngeprueft } from '@/lib/quelle-loeschen/spuren-arten'

/** Ergebnis je Datei oder Ordner; `fehler` (ganzer Satz) heisst: nicht geloescht oder ohne klare Antwort. */
export interface LoeschAntwort {
  name: string
  fehler?: string
  /** Was nicht entfernt werden konnte; leer = alles weg. */
  uebrig: Array<{ name?: string; was: string; grund: string }>
  mitgeloescht: SpurenZahl[]
  geblieben: SpurenZahl[]
  nichtPruefbar: SpurUngeprueft[]
  hinweise: string[]
}

/** Der Server hat nicht mit Klartext geantwortet (Netz, Zeitlimit): Ob etwas geschah, ist offen. */
class OhneAntwort extends Error {}

export async function sende<T>(libraryId: string, weg: string, body: unknown): Promise<T> {
  const res = await fetch(`/api/library/${encodeURIComponent(libraryId)}/quellen/${weg}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch((error: unknown) => { throw new OhneAntwort(error instanceof Error ? error.message : String(error)) })
  const json = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok && !json.error) throw new OhneAntwort(`HTTP ${res.status}`)
  if (!res.ok) throw new Error(json.error)
  return json
}

async function versuche(libraryId: string, weg: string, body: unknown, name: string): Promise<LoeschAntwort> {
  try {
    return { ...(await sende<{ ergebnis: LoeschAntwort }>(libraryId, weg, body)).ergebnis, name }
  } catch (error) {
    const grund = error instanceof Error ? error.message : String(error)
    const fehler = error instanceof OhneAntwort
      ? `Zu „${name}“ kam keine Antwort (${grund}). Ob gelöscht wurde, ist nicht sicher; bitte die Liste ansehen.`
      : `„${name}“ wurde nicht gelöscht: ${grund}`
    return { name, fehler, uebrig: [], mitgeloescht: [], geblieben: [], nichtPruefbar: [], hinweise: [] }
  }
}

/** Was gibt es zu diesen Dateien oder Ordnern? Liest nur. */
export async function ladeSpurenVorschau(libraryId: string, itemIds: string[]): Promise<SpurenVorschau> {
  return (await sende<{ vorschau: SpurenVorschau }>(libraryId, 'spuren', { itemIds })).vorschau
}

/**
 * Loescht nacheinander (Server-Route je Eintrag). Ein Fehler steht in der
 * Antwort des Eintrags. `zusammen`: Die weiteren Eintraege gehoeren zum ersten
 * und bleiben stehen, wenn er nicht geloescht werden konnte.
 */
export async function loescheEintraege(
  libraryId: string, ziele: ReadonlyArray<{ id: string; name: string }>, mitloeschen: SpurArt[], zusammen: boolean,
): Promise<LoeschAntwort[]> {
  const antworten: LoeschAntwort[] = []
  for (const { id, name } of ziele) {
    antworten.push(await versuche(libraryId, 'loeschen', { itemId: id, mitloeschen }, name))
    if (zusammen && antworten.length === 1 && antworten[0].fehler !== undefined) break
  }
  return antworten
}

/** Rest einer Datei, die im Speicher schon fehlt. */
export async function ladeRestVorschau(libraryId: string, sourceId: string): Promise<SpurenVorschau> {
  return (await sende<{ vorschau: SpurenVorschau }>(libraryId, 'reste', { sourceId, vorschau: true })).vorschau
}
export async function loescheRest(libraryId: string, sourceId: string, name: string, mitloeschen: SpurArt[]): Promise<LoeschAntwort[]> {
  return [await versuche(libraryId, 'reste', { sourceId, mitloeschen }, name)]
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
