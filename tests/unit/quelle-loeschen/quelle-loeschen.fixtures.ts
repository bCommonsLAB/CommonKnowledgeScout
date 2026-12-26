/** Speicher im Arbeitsspeicher (stabile Ids) und Medienablage fuer die Tests von `src/lib/quelle-loeschen/`. */
import { vi } from 'vitest'
import type { StorageItem, StorageProvider } from '@/lib/storage/types'

export function speicher(eintraege: Array<[id: string, parentId: string, name: string, type?: 'file' | 'folder']>) {
  const items = new Map<string, StorageItem>()
  for (const [id, parentId, name, type = 'file'] of eintraege) {
    items.set(id, { id, parentId, type, metadata: { name, size: 1, modifiedAt: new Date(0), mimeType: '' } } as StorageItem)
  }
  const fehlt = (id: string) => Object.assign(new Error(`Datei nicht gefunden (${id})`), { code: 'NOT_FOUND' })
  const entferne = (id: string) => {
    items.delete(id)
    for (const kind of [...items.values()].filter((i) => i.parentId === id)) entferne(kind.id)
  }
  const provider = {
    name: 'test', id: 'lib',
    getItemById: vi.fn(async (id: string) => {
      const item = items.get(id)
      if (!item) throw fehlt(id)
      return item
    }),
    listItemsById: vi.fn(async (id: string) => {
      if (id !== 'root' && !items.has(id)) throw fehlt(id)
      return [...items.values()].filter((i) => i.parentId === id)
    }),
    deleteItem: vi.fn(async (id: string) => {
      if (!items.has(id)) throw fehlt(id)
      entferne(id)
    }),
  }
  return { items, provider: provider as typeof provider & StorageProvider }
}

export function medienablage(blobs: Set<string>) {
  return {
    containerName: 'lokal',
    async *listFlat(prefix: string) { for (const name of [...blobs]) if (name.startsWith(prefix)) yield { name } },
    getBlobUrl: (pfad: string) => `https://medien.example/${pfad}`,
    exists: async (pfad: string) => blobs.has(pfad),
    deleteBlob: async (pfad: string) => { blobs.delete(pfad) },
  }
}
