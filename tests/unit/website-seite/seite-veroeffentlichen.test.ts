/**
 * Welle BR4: Ablauf „Seite veroeffentlichen“. Die Bruecken-Dienste sind gemockt;
 * geprueft wird die Reihenfolge (Bilder vor Publizieren), der Abbruch bei
 * fehlendem Bild, bei Fehlern und bei Warnungen ohne trotzWarnungen.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ pruefe: vi.fn(), lade: vi.fn(), bilder: vi.fn(), publiziere: vi.fn() }))
vi.mock('@/lib/website-seite/seite-pruefen', () => ({ pruefeSeite: h.pruefe, ladeSeite: h.lade }))
vi.mock('@/lib/mcp/website-bilder-veroeffentlichen', () => ({ BILDER_ORDNER_VORGABE: 'web/images', veroeffentlicheWebsiteBilder: h.bilder }))
vi.mock('@/lib/mcp/website-publizieren', () => ({ publiziereMarkdownQuelle: h.publiziere }))

import { seitenAdresse, veroeffentlicheSeite } from '@/lib/website-seite/seite-veroeffentlichen'
import type { Library } from '@/types/library'

const library = { id: 'lib-1', config: { publicPublishing: { slugName: 'klima', siteEnabled: true } } } as unknown as Library
const aufruf = (trotzWarnungen = false) => veroeffentlicheSeite({ library, userEmail: 'co@example.com', provider: {} as never, sourceId: 'q1', trotzWarnungen })
const pruefung = (o: Record<string, unknown> = {}) => ({
  quelle: 'start.md', sourceId: 'q1', detailViewType: 'website', fehler: [], warnungen: [], bilder: [], publiziert: null, veroeffentlichbar: true, ...o,
})

beforeEach(() => {
  h.pruefe.mockReset().mockResolvedValue(pruefung())
  h.lade.mockReset().mockResolvedValue({ source: { itemId: 'q1', parentId: 'p', name: 'start.md' }, markdown: '' })
  h.bilder.mockReset()
  h.publiziere.mockReset().mockResolvedValue({ quelle: 'start.md', fileId: 'q1', warnungen: [] })
})

describe('veroeffentlicheSeite', () => {
  it('zieht fehlende Bilder aus web/images VOR dem Publizieren nach und nennt Adresse', async () => {
    h.pruefe.mockResolvedValue(pruefung({ bilder: [{ name: 'hero.jpg', stand: 'fehlt-im-blob', imStorage: true }, { name: 'ok.jpg', stand: 'im-blob' }] }))
    const reihenfolge: string[] = []
    h.bilder.mockImplementation(async () => { reihenfolge.push('bild'); return { zeilen: [{ dateiname: 'hero.jpg', url: 'u', vorhanden: false }] } })
    h.publiziere.mockImplementation(async () => { reihenfolge.push('publizieren'); return { quelle: 'start.md', fileId: 'q1', warnungen: [] } })
    const r = await aufruf()
    expect(reihenfolge).toEqual(['bild', 'publizieren'])
    expect(h.bilder).toHaveBeenCalledTimes(1)
    expect(h.bilder.mock.calls[0][0]).toMatchObject({ quellPfad: 'web/images/hero.jpg', ueberschreiben: false })
    expect(r).toMatchObject({ stand: 'veroeffentlicht', bilderVeroeffentlicht: ['hero.jpg'], adresse: '/explore/klima', hinweis: null })
  })

  it('Bild nicht in web/images: Pruefung meldet Fehler, es wird nichts geschrieben', async () => {
    h.pruefe.mockResolvedValue(pruefung({ fehler: ['Bild "x.jpg" ist nicht veroeffentlicht und liegt nicht in web/images/'], veroeffentlichbar: false }))
    const r = await aufruf()
    expect(r).toMatchObject({ stand: 'abgebrochen' })
    expect((r as { grund: string }).grund).toContain('x.jpg')
    expect(h.bilder).not.toHaveBeenCalled()
    expect(h.publiziere).not.toHaveBeenCalled()
  })

  it('Bild scheitert beim Nachziehen: Abbruch mit Bildnamen, Seite NICHT publiziert', async () => {
    h.pruefe.mockResolvedValue(pruefung({ bilder: [{ name: 'hero.jpg', stand: 'fehlt-im-blob', imStorage: true }] }))
    h.bilder.mockResolvedValue({ zeilen: [{ dateiname: 'hero.jpg', fehler: 'Blob nicht erreichbar' }] })
    const r = await aufruf()
    expect(r).toMatchObject({ stand: 'abgebrochen' })
    expect((r as { grund: string }).grund).toMatch(/hero\.jpg.*Blob nicht erreichbar.*NICHT/)
    expect(h.publiziere).not.toHaveBeenCalled()
  })

  it('Warnungen blockieren ohne trotzWarnungen, mit trotzWarnungen nicht', async () => {
    h.pruefe.mockResolvedValue(pruefung({ warnungen: ['Pflichtfeld "title" fehlt'] }))
    expect(await aufruf(false)).toMatchObject({ stand: 'abgebrochen' })
    expect(h.publiziere).not.toHaveBeenCalled()
    expect(await aufruf(true)).toMatchObject({ stand: 'veroeffentlicht' })
    expect(h.publiziere.mock.calls[0][0]).toMatchObject({ trotzWarnungen: true })
  })

  it('Publizieren ueberspringt (uebersprungen): Abbruch mit dem Grund', async () => {
    h.publiziere.mockResolvedValue({ quelle: 'start.md', warnungen: [], uebersprungen: 'Fehler: Kein Text' })
    expect(await aufruf()).toMatchObject({ stand: 'abgebrochen', grund: 'Fehler: Kein Text' })
  })
})

describe('seitenAdresse', () => {
  it('ohne Slug: keine Adresse, Hinweis', () => {
    expect(seitenAdresse({ id: 'l', config: {} } as unknown as Library)).toMatchObject({ adresse: null })
  })
  it('siteEnabled aus: Adresse mit Hinweis', () => {
    const r = seitenAdresse({ id: 'l', config: { publicPublishing: { slugName: 's' } } } as unknown as Library)
    expect(r.adresse).toBe('/explore/s')
    expect(r.hinweis).toContain('siteEnabled')
  })
})
