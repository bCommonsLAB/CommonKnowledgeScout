/**
 * Welle O2: Lokale Medienablage — Ablegen, Lesen, Listen, Loeschen in einem
 * Ordner; Adressen relativ (/api/media/...); kein Pfad ausserhalb der Ablage.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import { LocalMediaStore, localMediaUrl, mediaPathSegments } from '@/lib/media/local-media-store'

let dir: string
let store: LocalMediaStore

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-medien-'))
  store = new LocalMediaStore(dir)
})

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('LocalMediaStore', () => {
  it('legt ab und liest zurueck, Content-Type aus der Endung', async () => {
    await store.uploadBuffer('lib/books/f1/abc.png', Buffer.from('bild'), 'image/png')
    expect(fs.readFileSync(path.join(dir, 'lib', 'books', 'f1', 'abc.png'), 'utf8')).toBe('bild')
    const { buffer, contentType } = await store.downloadBuffer('lib/books/f1/abc.png')
    expect(buffer.toString()).toBe('bild')
    expect(contentType).toBe('image/png')
    expect(await store.exists('lib/books/f1/abc.png')).toBe(true)
    expect(await store.exists('lib/books/f1/fehlt.png')).toBe(false)
  })

  it('legt eine Datei vom Dateisystem ab (Stream)', async () => {
    const quelle = path.join(dir, 'quelle.pdf')
    fs.writeFileSync(quelle, 'pdf-inhalt')
    await store.uploadFromFile('lib/books/f1/buch.pdf', quelle, 'application/pdf')
    const entry = await store.statBlob('lib/books/f1/buch.pdf')
    expect(entry).toMatchObject({ name: 'lib/books/f1/buch.pdf', size: 10, contentType: 'application/pdf' })
  })

  it('statBlob liefert null fuer Fehlendes, downloadBuffer wirft', async () => {
    expect(await store.statBlob('lib/nichts.png')).toBeNull()
    await expect(store.downloadBuffer('lib/nichts.png')).rejects.toThrow()
  })

  it('listet hierarchisch und flach', async () => {
    await store.uploadBuffer('lib/inbox/alice/a.png', Buffer.from('1'), 'image/png')
    await store.uploadBuffer('lib/inbox/alice/sub/b.png', Buffer.from('22'), 'image/png')
    await store.uploadBuffer('lib/inbox/bob/c.png', Buffer.from('333'), 'image/png')

    const ebene = await store.listByPrefix('lib/inbox/alice/')
    expect(ebene.files.map((f) => f.name)).toEqual(['lib/inbox/alice/a.png'])
    expect(ebene.folders).toEqual(['lib/inbox/alice/sub/'])
    expect(await store.listByPrefix('lib/gibtsnicht/')).toEqual({ files: [], folders: [] })

    const alle: string[] = []
    let bytes = 0
    for await (const e of store.listFlat('lib/')) {
      alle.push(e.name)
      bytes += e.size
    }
    expect(alle.sort()).toEqual(['lib/inbox/alice/a.png', 'lib/inbox/alice/sub/b.png', 'lib/inbox/bob/c.png'])
    expect(bytes).toBe(6)
  })

  it('loescht Datei und Prefix', async () => {
    await store.uploadBuffer('lib/books/f1/a.png', Buffer.from('1'), 'image/png')
    await store.uploadBuffer('lib/books/f1/b.png', Buffer.from('2'), 'image/png')
    await store.uploadBuffer('lib/books/f2/c.png', Buffer.from('3'), 'image/png')
    await store.deleteBlob('lib/books/f2/c.png')
    expect(await store.exists('lib/books/f2/c.png')).toBe(false)
    await expect(store.deleteBlob('lib/books/f2/c.png')).rejects.toThrow()
    expect(await store.deletePrefix('lib/books/f1/')).toBe(2)
    expect(fs.existsSync(path.join(dir, 'lib', 'books', 'f1'))).toBe(false)
  })

  it('vergibt relative Adressen, unabhaengig von Host und Port', () => {
    expect(store.getBlobUrl('lib/books/f1/abc.png')).toBe('/api/media/lib/books/f1/abc.png')
    expect(localMediaUrl('lib/website/images/mein bild.png')).toBe('/api/media/lib/website/images/mein%20bild.png')
    expect(store.containerName).toBe('lokal')
  })

  it('weist Pfade ausserhalb der Ablage ab', async () => {
    for (const bad of ['../x.png', 'lib/../../x.png', '/etc/passwd', 'lib//x.png', 'lib\\x.png', 'lib/./x.png', '']) {
      await expect(store.uploadBuffer(bad, Buffer.from('x'), 'image/png'), bad).rejects.toThrow(/ungueltiger Pfad/)
    }
    expect(() => mediaPathSegments('a/b/')).toThrow()
    expect(mediaPathSegments('a/b/', true)).toEqual(['a', 'b'])
  })

  it('verlangt einen absoluten Ordner', () => {
    expect(() => new LocalMediaStore('relativ/medien')).toThrow(/kein absoluter Pfad/)
  })
})
