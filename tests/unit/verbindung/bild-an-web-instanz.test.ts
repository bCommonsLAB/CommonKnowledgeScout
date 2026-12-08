/**
 * Welle H4b-2: Das Geraet prueft ein Bild vor dem Senden mit denselben Grenzen
 * wie die Web-Instanz und schickt nur Quelle, Bereich, Typ und Inhalt — keinen
 * Pfad. Eine Antwort in falscher Form ist ein Fehler.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({ schreiben: vi.fn(async (): Promise<unknown> => ({ ok: true, adresse: 'https://blob.web/x.png', hash: 'h', vorhanden: false })) }))
vi.mock('@/lib/verbindung/fern-lesen', () => ({
  fernSchreiben: stub.schreiben,
  WebInstanzFehler: class extends Error { constructor(readonly grund: string, m: string) { super(m) } },
}))

import { bildAnWebInstanz } from '@/lib/verbindung/bild-an-web-instanz'
import { BILD_MAX_BYTES } from '@/lib/geraete/medien-bild-format'

const ORT = { adresse: 'https://web.example.org', libraryId: 'buero' }
const bild = { quelle: 'pdf-1', bereich: 'books' as const, inhaltsTyp: 'image/png', inhalt: Buffer.from([1, 2, 3]), name: 'img-0.png' }

beforeEach(() => { vi.clearAllMocks() })

describe('bildAnWebInstanz', () => {
  it('schickt Quelle, Bereich, Typ und Inhalt (base64), keinen Pfad; gibt die Antwort zurueck', async () => {
    await expect(bildAnWebInstanz(ORT, bild)).resolves.toEqual({ adresse: 'https://blob.web/x.png', hash: 'h', vorhanden: false })
    expect(stub.schreiben).toHaveBeenCalledWith(ORT, 'medien.bildHochladen', { quelle: 'pdf-1', bereich: 'books', inhaltsTyp: 'image/png', daten: 'AQID' })
  })

  it.each([
    ['SVG', { inhaltsTyp: 'image/svg+xml' }, /nimmt sie nicht an/],
    ['zu gross', { inhalt: Buffer.alloc(BILD_MAX_BYTES + 1) }, /erlaubt sind 1 bis/],
    ['leer', { inhalt: Buffer.alloc(0) }, /erlaubt sind 1 bis/],
    ['Quelle mit Leerzeichen', { quelle: 'a b' }, /Kennung der Quelle/],
  ])('%s: wirft vor dem Senden', async (_n, mehr, meldung) => {
    await expect(bildAnWebInstanz(ORT, { ...bild, ...mehr })).rejects.toThrow(meldung)
    expect(stub.schreiben).not.toHaveBeenCalled()
  })

  it('Antwort in falscher Form: Fehler', async () => {
    stub.schreiben.mockResolvedValueOnce({ ok: true })
    await expect(bildAnWebInstanz(ORT, bild)).rejects.toThrow(/unbekannte Form/)
  })
})
