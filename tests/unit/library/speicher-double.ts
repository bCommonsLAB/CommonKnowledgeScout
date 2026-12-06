/**
 * Test-Double: Speicher im Arbeitsspeicher (Ordner und Textdateien) hinter dem
 * Ausschnitt des `StorageProvider`-Interface, den Library-Datei und
 * Vorlagen-Dateien brauchen. Kein echter Storage.
 */
import type { StorageItem } from '@/lib/storage/types'

interface Eintrag {
  id: string
  parentId: string
  type: 'file' | 'folder'
  name: string
  text: string
  modifiedAt: Date
}

export interface SpeicherDouble {
  listItemsById(folderId: string): Promise<StorageItem[]>
  createFolder(parentId: string, name: string): Promise<StorageItem>
  uploadFile(parentId: string, file: File): Promise<StorageItem>
  deleteItem(itemId: string): Promise<void>
  getBinary(fileId: string): Promise<{ blob: Blob; mimeType: string }>
  /** Datei direkt ablegen (Pfad mit `/`), z. B. um Bestand vorzubereiten. */
  lege(pfad: string, text: string, modifiedAt?: Date): void
  /** Text einer Datei oder null. */
  text(pfad: string): string | null
  pfade(): string[]
  schreibzugriffe: number
  /** Wirft beim naechsten Schreiben (Upload/Ordner/Loeschen). */
  scheitereBeimSchreiben: string | null
}

export function speicherDouble(): SpeicherDouble {
  const eintraege = new Map<string, Eintrag>()
  let zaehler = 0

  const alsItem = (e: Eintrag): StorageItem => ({
    id: e.id, parentId: e.parentId, type: e.type,
    metadata: { name: e.name, size: e.text.length, modifiedAt: e.modifiedAt, mimeType: e.type === 'folder' ? 'folder' : 'text/plain' },
  })
  const kinder = (parentId: string): Eintrag[] => [...eintraege.values()].filter((e) => e.parentId === parentId)
  const neu = (parentId: string, type: 'file' | 'folder', name: string, text: string, modifiedAt: Date): Eintrag => {
    const e: Eintrag = { id: `id-${++zaehler}`, parentId, type, name, text, modifiedAt }
    eintraege.set(e.id, e)
    return e
  }
  const pfadVon = (e: Eintrag): string => {
    const eltern = eintraege.get(e.parentId)
    return eltern ? `${pfadVon(eltern)}/${e.name}` : e.name
  }
  const findePfad = (pfad: string): Eintrag | null => [...eintraege.values()].find((e) => pfadVon(e) === pfad) ?? null

  const double: SpeicherDouble = {
    schreibzugriffe: 0,
    scheitereBeimSchreiben: null,
    async listItemsById(folderId) {
      return kinder(folderId).map(alsItem)
    },
    async createFolder(parentId, name) {
      if (double.scheitereBeimSchreiben) throw new Error(double.scheitereBeimSchreiben)
      double.schreibzugriffe++
      return alsItem(neu(parentId, 'folder', name, '', new Date()))
    },
    async uploadFile(parentId, file) {
      if (double.scheitereBeimSchreiben) throw new Error(double.scheitereBeimSchreiben)
      if (kinder(parentId).some((e) => e.name === file.name)) throw new Error(`Datei "${file.name}" existiert bereits`)
      double.schreibzugriffe++
      return alsItem(neu(parentId, 'file', file.name, await file.text(), new Date()))
    },
    async deleteItem(itemId) {
      if (double.scheitereBeimSchreiben) throw new Error(double.scheitereBeimSchreiben)
      if (!eintraege.delete(itemId)) throw new Error('404 not found')
      double.schreibzugriffe++
    },
    async getBinary(fileId) {
      const e = eintraege.get(fileId)
      if (!e || e.type !== 'file') throw new Error('404 not found')
      return { blob: new Blob([e.text]), mimeType: 'text/plain' }
    },
    lege(pfad, text, modifiedAt = new Date()) {
      const teile = pfad.split('/')
      let parentId = 'root'
      for (const ordner of teile.slice(0, -1)) {
        const da = kinder(parentId).find((e) => e.type === 'folder' && e.name === ordner)
        parentId = (da ?? neu(parentId, 'folder', ordner, '', modifiedAt)).id
      }
      const name = teile[teile.length - 1]
      const da = kinder(parentId).find((e) => e.type === 'file' && e.name === name)
      if (da) eintraege.delete(da.id)
      neu(parentId, 'file', name, text, modifiedAt)
    },
    text(pfad) {
      const e = findePfad(pfad)
      return e && e.type === 'file' ? e.text : null
    },
    pfade() {
      return [...eintraege.values()].filter((e) => e.type === 'file').map(pfadVon).sort()
    },
  }
  return double
}
