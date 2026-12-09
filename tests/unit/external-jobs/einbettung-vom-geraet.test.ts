/**
 * Welle H4b-4 (E17 a): Die Einbettungen eines Auftrags auf dem Geraet gehen
 * mit einem Ticket der Web-Instanz an `/api/rag/embed-text` (seit Secretary
 * T1c sofort). Ohne Auftrag kein Ticket: laut. Der Dienst-Schluessel dieser
 * Instanz und die Korrelations-Kopfzeilen bleiben weg. Modell, Dimension und
 * Laenge jedes Vektors muessen zur Library passen, sonst wirft der Ingest.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ort = vi.hoisted(() => ({ wert: { art: 'diese-instanz' } as { art: 'diese-instanz' } | { art: 'geraet'; ort: { adresse: string; libraryId: string } } }))
vi.mock('@/lib/external-jobs/ausfuehrungs-ort', () => ({ ausfuehrungsOrt: async () => ort.wert }))
const sender = vi.hoisted(() => ({ eingaben: [] as unknown[] }))
vi.mock('@/lib/external-jobs/transformer-vom-geraet', () => ({
  transformerSenderVomGeraet: (e: unknown) => {
    sender.eingaben.push(e)
    return async () => new Response('{}')
  },
}))

import { einbettungsSenderFuer, EINBETTUNG_PFAD, pruefeEinbettungPasst } from '@/lib/external-jobs/einbettung-vom-geraet'
import { embedTextRag } from '@/lib/secretary/client'
import { TICKET_ROUTEN } from '@/lib/geraete/secretary-ticket-format'

const WEB = { adresse: 'https://web.example.org', libraryId: 'buero' }

beforeEach(() => {
  ort.wert = { art: 'diese-instanz' }
  sender.eingaben = []
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('einbettungsSenderFuer', () => {
  it('Route steht als „sofort“ in den Ticket-Routen', () => {
    expect(TICKET_ROUTEN[EINBETTUNG_PFAD]).toBe('sofort')
  })

  it('Library dieser Instanz: kein Sender, der Weg bleibt unveraendert', async () => {
    expect(await einbettungsSenderFuer('eigen', 'job-1')).toBeUndefined()
    expect(sender.eingaben).toHaveLength(0)
  })

  it('auf dem Geraet: Sender mit Auftrag, Route und Zeitgrenze', async () => {
    ort.wert = { art: 'geraet', ort: WEB }
    expect(await einbettungsSenderFuer('buero', 'job-1')).toBeTypeOf('function')
    expect(sender.eingaben[0]).toMatchObject({ ort: WEB, auftrag: 'job-1', pfad: '/api/rag/embed-text', timeoutMs: 60_000 })
  })

  it('auf dem Geraet ohne Auftrag: laut, kein Ticket', async () => {
    ort.wert = { art: 'geraet', ort: WEB }
    await expect(einbettungsSenderFuer('buero', undefined)).rejects.toThrow(/nur als Auftrag/)
    expect(sender.eingaben).toHaveLength(0)
  })
})

describe('embedTextRag mit Sender', () => {
  it('sendet den JSON-Koerper ueber den Sender, ohne Schluessel, Kennungen und gesperrte Optionen', async () => {
    vi.stubEnv('SECRETARY_SERVICE_URL', '')
    vi.stubEnv('SECRETARY_SERVICE_API_KEY', '')
    const fetchNie = vi.fn()
    vi.stubGlobal('fetch', fetchNie)
    const gesendet: Array<{ koerper: string; kopf: Record<string, string> }> = []
    const antwort = await embedTextRag({
      markdown: '# Text', documentId: 'd1', chunkSize: 500, chunkOverlap: 50, embeddingModel: 'voyage-3-large', embedding_dimensions: 4,
      correlationHeaders: { 'X-Job-Id': 'job-1' },
      senden: async (koerper, kopf) => {
        gesendet.push({ koerper, kopf })
        return new Response(JSON.stringify({ status: 'success', data: { chunks: [], embedding_dimensions: 4, embedding_model: 'voyage-3-large' } }))
      },
    })
    expect(antwort.status).toBe('success')
    expect(fetchNie).not.toHaveBeenCalled()
    expect(gesendet[0].kopf).toEqual({ 'Content-Type': 'application/json' })
    const koerper = JSON.parse(gesendet[0].koerper) as Record<string, unknown>
    expect(koerper).toMatchObject({ markdown: '# Text', document_id: 'd1', embedding_model: 'voyage-3-large', embedding_dimensions: 4 })
    for (const name of ['callback_url', 'callback_token', 'wait_ms', 'url']) expect(koerper).not.toHaveProperty(name)
  })

  it('Fehlerstatus des Secretary bleibt ein Fehler', async () => {
    await expect(embedTextRag({ markdown: 'x', senden: async () => new Response('kaputt', { status: 403 }) })).rejects.toThrow(/403/)
  })
})

describe('pruefeEinbettungPasst', () => {
  const soll = { modell: 'voyage-3-large', dimension: 3 }

  it('passt: kein Fehler', () => {
    expect(() => pruefeEinbettungPasst({ ...soll, vektoren: [[1, 2, 3], [0, 0, 1]] }, soll, 'a')).not.toThrow()
  })

  it('anderes Modell, andere Dimension oder ein Vektor falscher Laenge: laut', () => {
    expect(() => pruefeEinbettungPasst({ modell: 'voyage-3', dimension: 3, vektoren: [] }, soll, 'a')).toThrow(/voyage-3“.*voyage-3-large/)
    expect(() => pruefeEinbettungPasst({ modell: 'voyage-3-large', dimension: 4, vektoren: [] }, soll, 'a')).toThrow(/Dimension 4/)
    expect(() => pruefeEinbettungPasst({ ...soll, vektoren: [[1, 2, 3], [1, 2]] }, soll, 'a')).toThrow(/Vektor 1 hat 2 Werte/)
  })
})
