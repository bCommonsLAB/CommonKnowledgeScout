/**
 * Sicherheitswelle „Rollen-Rest" (20.12.2026): `uebersetzungen_lesen` meldet
 * `darfKorrigieren` nach derselben Stufe wie die Weiche fuer
 * `uebersetzung_korrigieren` (`mitgestalten`: Owner und Co-Creators) und wie
 * die App-Route `doc-translations` (`isCoCreatorOrOwner`). Vorher stand hier
 * `isModeratorOrOwner`: Co-Creators sahen `false`, Moderation `true`.
 * Rollen echt gegen die Mongo-Attrappe; der Uebersetzungsdienst ist gemockt.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())

const h = vi.hoisted(() => ({
  email: '',
  loadDocTranslations: vi.fn(),
  registriert: new Map<string, (args: never) => Promise<unknown>>(),
}))
vi.mock('@/lib/doc-translations/service', () => ({ loadDocTranslations: h.loadDocTranslations, mutateDocTranslation: vi.fn() }))
vi.mock('@/lib/mcp/tool-shared', async () => {
  const { z } = await import('zod')
  return {
    LIBRARY_ID: z.string(),
    mcpUserEmail: () => h.email,
    requireLibrary: async () => ({ id: 'lib-a' }),
    jsonResult: (wert: unknown) => ({ ok: true, wert }),
    errorResult: (fehler: unknown) => ({ ok: false, fehler: (fehler as Error).message }),
  }
})

import { registerUebersetzungKorrigierenTools } from '@/lib/mcp/tools-uebersetzung-korrigieren'
import { WERKZEUG_RECHTE } from '@/lib/mcp/werkzeug-rechte'
import { CO, LESERIN, LIB, MITWIRKEND, MODERATION, OWNER, rollenAnlegen } from '../api/rollen-routen.fixtures'

const server = {
  registerTool: (name: string, _schema: unknown, handler: (args: never) => Promise<unknown>) => { h.registriert.set(name, handler) },
} as never

async function darfKorrigieren(email: string): Promise<boolean> {
  h.email = email
  const lesen = h.registriert.get('uebersetzungen_lesen')
  if (!lesen) throw new Error('uebersetzungen_lesen nicht registriert')
  const antwort = (await lesen({ libraryId: LIB, sourceId: 'quelle-1' } as never)) as { ok: boolean; wert: { darfKorrigieren: boolean } }
  expect(antwort.ok).toBe(true)
  // Die Rolle geht als drittes Argument an den Dienst und kommt als canEdit zurueck.
  const canEdit = h.loadDocTranslations.mock.calls.at(-1)?.[2]
  expect(antwort.wert.darfKorrigieren).toBe(canEdit)
  return antwort.wert.darfKorrigieren
}

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.clearAllMocks()
  h.registriert.clear()
  registerUebersetzungKorrigierenTools(server)
  h.loadDocTranslations.mockImplementation(async (_lib: unknown, _id: string, canEdit: boolean) => ({ exists: true, canEdit, locales: [] }))
  await rollenAnlegen()
})

describe('uebersetzungen_lesen: darfKorrigieren', () => {
  it.each([OWNER, CO])('%s darf korrigieren', async (email) => {
    expect(await darfKorrigieren(email)).toBe(true)
  })

  it.each([MODERATION, MITWIRKEND, LESERIN])('%s darf nicht korrigieren', async (email) => {
    expect(await darfKorrigieren(email)).toBe(false)
  })

  it('uebersetzung_korrigieren verlangt an der Weiche dieselbe Stufe', () => {
    expect(WERKZEUG_RECHTE.get('uebersetzung_korrigieren')?.stufe).toBe('mitgestalten')
    expect(WERKZEUG_RECHTE.get('uebersetzungen_lesen')?.stufe).toBe('lesen')
  })
})
