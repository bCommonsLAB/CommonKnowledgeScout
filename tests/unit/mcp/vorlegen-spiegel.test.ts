/**
 * Spiegel-Datei des Transkripts fuer transformation_vorbereiten: Der Agent
 * liest den Wortlaut zuerst dort — die Antwort muss sagen, wo die Datei liegt,
 * ob sie den Stand der Datenbank traegt und was zu tun ist, wenn nicht.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'

const resolveArtifact = vi.fn()
vi.mock('@/lib/shadow-twin/artifact-resolver', () => ({ resolveArtifact: (...a: unknown[]) => resolveArtifact(...a) }))

import { findeTranskriptDatei } from '@/lib/mcp/vorlegen-spiegel'

const TRANSKRIPT = '--- Seite 1 ---\nErste Seite.\n\n--- Seite 2 ---\nZweite Seite.\n'
const QUELLE = { itemId: 's1', parentId: 'p1', name: 'Werk.pdf' }

function library(persistToFilesystem?: boolean): Library {
  return { id: 'lib', config: { shadowTwin: { persistToFilesystem } } } as unknown as Library
}

function provider(dateiText: string): StorageProvider {
  return {
    getPathById: vi.fn(async () => '/Ordner/_Werk.pdf/Werk.md'),
    getBinary: vi.fn(async () => ({ blob: new Blob([dateiText]), mimeType: 'text/markdown' })),
  } as unknown as StorageProvider
}

describe('findeTranskriptDatei', () => {
  beforeEach(() => resolveArtifact.mockReset())

  it('Datei mit dem Stand der Datenbank: Pfad library-relativ, stand gleich', async () => {
    resolveArtifact.mockResolvedValue({ fileId: 'f1', fileName: 'Werk.md', location: 'dotFolder' })
    const r = await findeTranskriptDatei({ library: library(true), provider: provider(TRANSKRIPT), source: QUELLE, transkript: TRANSKRIPT })
    expect(r).toEqual({ vorhanden: true, pfad: 'Ordner/_Werk.pdf/Werk.md', stand: 'gleich', hinweis: null })
    expect(resolveArtifact).toHaveBeenCalledWith(expect.anything(), {
      sourceItemId: 's1', sourceName: 'Werk.pdf', parentId: 'p1', targetLanguage: '', preferredKind: 'transcript',
    })
  })

  it('Datei mit anderem Wortlaut: weicht_ab, nicht als Wortlaut nehmen', async () => {
    resolveArtifact.mockResolvedValue({ fileId: 'f1', fileName: 'Werk.md', location: 'dotFolder' })
    const r = await findeTranskriptDatei({
      library: library(true), provider: provider(TRANSKRIPT.replace('Zweite', 'Von Hand geänderte')), source: QUELLE, transkript: TRANSKRIPT,
    })
    expect(r).toMatchObject({ vorhanden: true, pfad: 'Ordner/_Werk.pdf/Werk.md', stand: 'weicht_ab' })
    expect(r.hinweis).toMatch(/NICHT als Wortlaut/)
    expect(r.hinweis).toMatch(/Anwender fragen/)
  })

  it('keine Datei im Speicher: Klartext mit Weg zur Datei und Rückfrage', async () => {
    resolveArtifact.mockResolvedValue(null)
    const p = provider('')
    const r = await findeTranskriptDatei({ library: library(true), provider: p, source: QUELLE, transkript: TRANSKRIPT })
    expect(r).toMatchObject({ vorhanden: false, pfad: null, stand: null })
    expect(r.hinweis).toMatch(/keine Transkript-Datei zu "Werk\.pdf"/)
    expect(r.hinweis).toMatch(/twins_synchronisieren \(preset export\)/)
    expect(r.hinweis).toMatch(/Anwender fragen/)
    expect(p.getBinary).not.toHaveBeenCalled()
  })

  it('Bestand der Library noch nicht ins Verzeichnis geschrieben: eigener Grund', async () => {
    resolveArtifact.mockResolvedValue(null)
    const r = await findeTranskriptDatei({ library: library(false), provider: provider(''), source: QUELLE, transkript: TRANSKRIPT })
    expect(r.hinweis).toMatch(/Twin-Bestand dieser Library ist noch nicht ins Verzeichnis geschrieben/)
  })
})
