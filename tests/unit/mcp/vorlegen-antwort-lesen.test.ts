/**
 * transformation_vorlegen: Antwort inline oder als Datei der Library — genau
 * eines von beiden, nie leer, nie ueber der Obergrenze.
 */
import { describe, expect, it } from 'vitest'
import type { StorageProvider } from '@/lib/storage/types'
import { MAX_ANTWORT_ZEICHEN, leseAntwortText } from '@/lib/mcp/vorlegen-antwort-lesen'

const PROVIDER = {
  listItemsById: async (id: string) => id === 'root'
    ? [{ id: 'f-arbeit', type: 'folder', metadata: { name: 'agent-arbeit' } }]
    : [{ id: 'd-antwort', type: 'file', metadata: { name: 'antwort.json' } }],
  getBinary: async (id: string) => ({ blob: new Blob([id === 'd-antwort' ? '{"felder":{"title":"A"}}' : '']) }),
} as unknown as StorageProvider

describe('leseAntwortText', () => {
  it('liest inline als Objekt oder Text', async () => {
    expect(await leseAntwortText(PROVIDER, { felder: { title: 'A' } }, undefined)).toBe('{"felder":{"title":"A"}}')
    expect(await leseAntwortText(PROVIDER, '{"felder":{}}', undefined)).toBe('{"felder":{}}')
  })

  it('liest die Datei unter antwortPfad ueber den Storage-Provider', async () => {
    expect(await leseAntwortText(PROVIDER, undefined, 'agent-arbeit/antwort.json')).toBe('{"felder":{"title":"A"}}')
  })

  it('wirft bei beidem, keinem, leerer und zu langer Antwort', async () => {
    await expect(leseAntwortText(PROVIDER, {}, 'agent-arbeit/antwort.json')).rejects.toThrow(/Genau eines/)
    await expect(leseAntwortText(PROVIDER, undefined, undefined)).rejects.toThrow(/Genau eines/)
    await expect(leseAntwortText(PROVIDER, '   ', undefined)).rejects.toThrow(/leer/)
    await expect(leseAntwortText(PROVIDER, 'x'.repeat(MAX_ANTWORT_ZEICHEN + 1), undefined)).rejects.toThrow(/höchstens/)
  })
})
