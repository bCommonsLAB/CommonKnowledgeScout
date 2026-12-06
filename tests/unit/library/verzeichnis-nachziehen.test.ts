/**
 * Nachzug von Embedding-Datei und Veroeffentlichungsstand nach Ingest und
 * Publizieren (ADR 0015, Stufe 2): Schritte je Anlass, kein Wurf, Grund sichtbar.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({ fahreIndexSchritte: vi.fn(), getServerProvider: vi.fn(), warn: vi.fn() }))
vi.mock('@/lib/library/verzeichnis-index', () => ({ INDEX_SEITE_MAX: 2, fahreIndexSchritte: stub.fahreIndexSchritte }))
vi.mock('@/lib/storage/server-provider', () => ({ getServerProvider: stub.getServerProvider }))
vi.mock('@/lib/debug/logger', () => ({ FileLogger: { warn: stub.warn, info: vi.fn() } }))

import { zieheVerzeichnisNach } from '@/lib/library/verzeichnis-nachziehen'
import type { Library } from '@/types/library'

const library = (persist = true) => ({
  id: 'lib-1', label: 'L', type: 'local', path: '/x', isEnabled: true, transcription: 'shadowTwin',
  config: { shadowTwin: { persistToFilesystem: persist } },
}) as unknown as Library

describe('zieheVerzeichnisNach', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    stub.getServerProvider.mockResolvedValue({ name: 'provider' })
  })

  it('Ingest zieht Embedding-Datei und Frontmatter nach, je Dokument eine Zeile', async () => {
    stub.fahreIndexSchritte.mockResolvedValue({
      embeddings: { zeilen: [{ fileId: 'a', stand: 'fehlt', aktion: 'geschrieben' }] },
      veroeffentlichung: { zeilen: [{ fileId: 'a', stand: 'abweichend', geschrieben: 'twin_folder' }] },
    })
    const ergebnis = await zieheVerzeichnisNach({ library: library(), userEmail: 'o@x', fileIds: ['a'], anlass: 'ingest' })
    expect(stub.fahreIndexSchritte).toHaveBeenCalledWith(expect.objectContaining({
      schreiben: true, schritte: { embeddings: true, veroeffentlichung: true, uebersetzungen: true, medien: true }, auswahl: { fileIds: ['a'], anzahl: 1 },
    }))
    expect(ergebnis).toEqual({
      nachgezogen: true, anlass: 'ingest', offen: 0,
      zeilen: [{ fileId: 'a', embedding: { stand: 'fehlt', aktion: 'geschrieben' }, veroeffentlichung: { stand: 'abweichend', geschrieben: true } }],
    })
  })

  it('Publizieren schreibt nur das Frontmatter und zaehlt Uebersprungenes als offen', async () => {
    stub.fahreIndexSchritte.mockResolvedValue({
      veroeffentlichung: { zeilen: [{ fileId: 'a', stand: 'abweichend', uebersprungen: 'skipped_legacy_sidecar', grund: 'Alt-Form' }] },
    })
    const ergebnis = await zieheVerzeichnisNach({ library: library(), userEmail: 'o@x', fileIds: ['a', 'a'], anlass: 'publizieren' })
    expect(stub.fahreIndexSchritte.mock.calls[0][0].schritte).toEqual({ embeddings: false, veroeffentlichung: true, uebersetzungen: false, medien: false })
    expect(ergebnis).toMatchObject({ nachgezogen: true, offen: 1 })
    expect(stub.warn).toHaveBeenCalled()
  })

  it('Uebersetzen zieht nur uebersetzungen.json nach; nicht zuordenbar bleibt offen', async () => {
    stub.fahreIndexSchritte.mockResolvedValue({
      uebersetzungen: { zeilen: [{ fileId: 'a', stand: 'nicht-zuordenbar', grund: 'kein Twin-Ordner' }] },
    })
    const ergebnis = await zieheVerzeichnisNach({ library: library(), userEmail: 'o@x', fileIds: ['a'], anlass: 'uebersetzt' })
    expect(stub.fahreIndexSchritte.mock.calls[0][0].schritte).toEqual({ embeddings: false, veroeffentlichung: false, uebersetzungen: true, medien: false })
    expect(ergebnis).toMatchObject({
      nachgezogen: true, offen: 1,
      zeilen: [{ fileId: 'a', uebersetzungen: { stand: 'nicht-zuordenbar', grund: 'kein Twin-Ordner' } }],
    })
  })

  it('teilt grosse Auswahlen in Seiten', async () => {
    stub.fahreIndexSchritte.mockResolvedValue({ veroeffentlichung: { zeilen: [] } })
    await zieheVerzeichnisNach({ library: library(), userEmail: 'o@x', fileIds: ['a', 'b', 'c'], anlass: 'index-entfernt' })
    expect(stub.fahreIndexSchritte.mock.calls.map((c) => c[0].auswahl.fileIds)).toEqual([['a', 'b'], ['c']])
  })

  it('wirft nicht, sondern nennt den Grund — offener Twin-Export', async () => {
    const ergebnis = await zieheVerzeichnisNach({ library: library(false), userEmail: 'o@x', fileIds: ['a'], anlass: 'ingest' })
    expect(ergebnis).toMatchObject({ nachgezogen: false, fileIds: ['a'] })
    expect(stub.fahreIndexSchritte).not.toHaveBeenCalled()
  })

  it('wirft nicht, sondern nennt den Grund — Speicherfehler', async () => {
    stub.fahreIndexSchritte.mockRejectedValue(new Error('nicht verbunden'))
    const ergebnis = await zieheVerzeichnisNach({ library: library(), userEmail: 'o@x', fileIds: ['a'], anlass: 'ingest' })
    expect(ergebnis).toEqual({ nachgezogen: false, anlass: 'ingest', fileIds: ['a'], grund: 'nicht verbunden' })
  })
})
