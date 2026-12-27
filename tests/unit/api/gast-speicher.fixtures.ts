/** Nachgebauter Speicher fuer die Gast-Library-Tests. Ohne App-Module: Die Attrappen laden diese Datei, sonst wartet der Import auf sich selbst. */
import { vi } from 'vitest'
import type { StorageItem } from '@/lib/storage/types'
import { BESITZER as OWNER } from '../repositories/libraries-fixtures'

const CO = 'co@example.org'

/** Verbindungen je Konto; `getStorageConnection` antwortet nur dem eigenen Konto. */
export const verbindungen = [
  { id: 'v-1', ownerEmail: OWNER, label: 'Meine Wolke', type: 'nextcloud', nextcloud: { webdavUrl: 'https://cloud.example.com/remote.php/dav/files/ona', username: 'ona', appPassword: 'geheim-1' }, lastTest: null, createdAt: 'T', updatedAt: 'U' },
  { id: 'v-2', ownerEmail: OWNER, label: 'Meine Wolke 2', type: 'onedrive', lastTest: null, createdAt: 'T', updatedAt: 'U' },
  { id: 'v-co', ownerEmail: CO, label: 'Eigene Wolke', type: 'nextcloud', nextcloud: { webdavUrl: 'https://cloud.example.com/remote.php/dav/files/coco', username: 'coco', appPassword: 'geheim-2' }, lastTest: null, createdAt: 'T', updatedAt: 'U' },
]

/** Ordner im Speicher des Gastgebers, als Pfade. */
export const speicher = { ordner: new Set<string>(), createFolder: vi.fn(), deleteItem: vi.fn() }

export const alsItem = (pfad: string): StorageItem => ({ id: pfad, parentId: '', type: 'folder', metadata: { name: pfad.split('/').pop() ?? '', size: 0, modifiedAt: new Date(0), mimeType: 'folder' } }) as StorageItem
const eltern = (pfad: string) => pfad.slice(0, pfad.lastIndexOf('/'))
const provider = {
  name: 'Nachbau',
  listItemsById: async (id: string) => [...speicher.ordner].filter((p) => eltern(p) === (id === 'root' ? '' : id)).map(alsItem),
  createFolder: (id: string, name: string) => speicher.createFolder(id, name),
  deleteItem: (id: string) => speicher.deleteItem(id),
}
export const fabrik = { setLibraries: vi.fn() }
export const fabrikAttrappe = () => ({
  getServerStorageFactory: () => ({ setApiBaseUrl: vi.fn(), setUserEmail: vi.fn(), setLibraries: fabrik.setLibraries, getProvider: async () => provider }),
})
export const verbindungenAttrappe = {
  listStorageConnections: async (email: string) => verbindungen.filter((v) => v.ownerEmail === email.trim()),
  getStorageConnection: async (email: string, id: string) => verbindungen.find((v) => v.id === id && v.ownerEmail === email.trim()) ?? null,
}
