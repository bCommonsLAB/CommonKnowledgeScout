/**
 * @fileoverview Misst die Kennungen eines Ordners ueber den echten `FileSystemProvider`.
 *
 * Die Kennung kommt von `FileSystemProvider.listItemsById` (keine Kopie der
 * Formel). Die Bestandteile liest dieses Modul zusaetzlich einzeln aus dem
 * Dateisystem, damit man sieht, WELCHER Bestandteil abweicht.
 * Der Provider verwirft Eintraege, die er nicht lesen kann, stillschweigend;
 * hier werden sie ueber den Abgleich mit `readdir` sichtbar gemacht.
 */

import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import * as os from 'node:os'
import { FileSystemProvider } from '@/lib/storage/filesystem-provider'
import type { StorageItem } from '@/lib/storage/types'
import { endungVon, kurzHash, pfadHash, vergleicheNamen } from './hilfen'
import { MESS_FORMAT, type Art, type Bestandteile, type MessDatei, type MessEintrag, type MessFehler } from './typen'

export interface MessOptionen {
  wurzel: string
  maxDateien: number
  label: string
}

const KOPF_BYTES = 4096

async function kopfHash(absolut: string, groesse: number): Promise<string | null> {
  if (groesse === 0) return null
  const fd = await fs.open(absolut, 'r')
  try {
    const puffer = Buffer.alloc(Math.min(KOPF_BYTES, groesse))
    await fd.read(puffer, 0, puffer.length, 0)
    return kurzHash(puffer)
  } finally {
    await fd.close()
  }
}

async function bestandteile(absolut: string, name: string, art: Art): Promise<Bestandteile> {
  const s = await fs.stat(absolut)
  return {
    nameHash: kurzHash(name),
    groesse: s.size,
    // Ganze Millisekunden wie im Provider (`getTime()`), nicht `mtimeMs` mit Bruchteil.
    mtimeMs: s.mtime.getTime(),
    ctimeMs: s.ctime.getTime(),
    birthtimeMs: s.birthtime.getTime(),
    inode: String(s.ino),
    kopfHash4k: art === 'datei' ? await kopfHash(absolut, s.size) : null,
  }
}

function grundVon(e: unknown): string {
  const code = (e as NodeJS.ErrnoException)?.code
  return code ? `${code}` : e instanceof Error ? e.message : String(e)
}

export async function messeOrdner(opt: MessOptionen): Promise<MessDatei> {
  const provider = new FileSystemProvider(opt.wurzel)
  const eintraege: MessEintrag[] = []
  const fehler: MessFehler[] = []
  let dateien = 0
  let abgeschnitten = false

  async function geheOrdner(ordnerId: string, relDir: string): Promise<void> {
    const absDir = path.join(opt.wurzel, relDir)
    let namen: string[]
    let items: StorageItem[]
    try {
      namen = (await fs.readdir(absDir)).sort(vergleicheNamen)
      items = await provider.listItemsById(ordnerId)
    } catch (e) {
      fehler.push({ pfadHash: pfadHash(relDir), endung: '', art: 'ordner', grund: `Ordner nicht lesbar: ${grundVon(e)}` })
      return
    }
    const nachName = new Map(items.map((i) => [i.metadata.name, i]))
    for (const name of namen) {
      if (abgeschnitten) return
      const rel = relDir === '' ? name : `${relDir}/${name}`
      const base = { pfadHash: pfadHash(rel), endung: endungVon(name) }
      const item = nachName.get(name)
      if (!item) {
        fehler.push({ ...base, art: 'unbekannt', grund: 'Provider lieferte den Eintrag nicht (Zugriff oder Kennung fehlgeschlagen)' })
        continue
      }
      const art: Art = item.type === 'folder' ? 'ordner' : 'datei'
      if (art === 'datei') {
        if (dateien >= opt.maxDateien) { abgeschnitten = true; return }
        dateien += 1
      }
      try {
        eintraege.push({ ...base, art, kennung: item.id, bestandteile: await bestandteile(path.join(absDir, name), name, art) })
      } catch (e) {
        fehler.push({ ...base, art, grund: `Bestandteile nicht lesbar: ${grundVon(e)}` })
        continue
      }
      if (art === 'ordner') await geheOrdner(item.id, rel)
    }
  }

  // Der Provider meldet jeden Aufruf per console.log; bei tausenden Dateien ist das nur Laerm.
  const urspruenglichesLog = console.log
  console.log = () => {}
  try {
    await geheOrdner('root', '')
  } finally {
    console.log = urspruenglichesLog
  }
  return {
    format: MESS_FORMAT, label: opt.label, gemessenAm: new Date().toISOString(),
    plattform: `${os.platform()} ${os.arch()}`, maxDateien: opt.maxDateien, abgeschnitten, eintraege, fehler,
  }
}
