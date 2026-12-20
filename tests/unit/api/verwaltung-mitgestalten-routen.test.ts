/**
 * Sicherheitswelle `isModeratorOrOwner` (20.12.2026), Gruppe A Verwaltung:
 * Uebersetzungen korrigieren und der Fragen-Log (einsehen, Antworten
 * verwerfen) sind seit BR1 Mitgestalten. Owner und Co-Creator duerfen;
 * Leserin, Moderation und Mitwirkende nicht. Rechte echt (Mongo-Attrappe).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  currentUser: vi.fn(),
  loadDocTranslations: vi.fn(),
  mutateDocTranslation: vi.fn(),
  getQueryLogById: vi.fn(),
  leseEintragFuerVerwaltung: vi.fn(),
}))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/chat/loader', () => ({
  loadLibraryChatContext: async (_email: string, libraryId: string) => ({ library: { id: libraryId, config: {} } }),
}))
vi.mock('@/lib/doc-translations/service', () => ({
  loadDocTranslations: h.loadDocTranslations,
  mutateDocTranslation: h.mutateDocTranslation,
  retranslateDocLocale: vi.fn(),
}))
vi.mock('@/lib/db/queries-repo', () => ({ getQueryLogById: h.getQueryLogById, deleteQueryLog: vi.fn() }))
vi.mock('@/lib/db/queries-verwaltung', () => ({ leseEintragFuerVerwaltung: h.leseEintragFuerVerwaltung }))

import { GET as uebersetzungenLesen, POST as uebersetzungAendern } from '@/app/api/library/[libraryId]/doc-translations/route'
import { GET as frageLesen } from '@/app/api/chat/[libraryId]/queries/[queryId]/route'
import { pruefeVerwaltungsZugang } from '@/lib/chat/verwaltung/zugang'
import { CO, LIB, NICHT_MITGESTALTEN, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

const libParams = { params: Promise.resolve({ libraryId: LIB }) }
const frageParams = { params: Promise.resolve({ libraryId: LIB, queryId: 'frage-1' }) }

function anmelden(email: string): void {
  h.auth.mockResolvedValue({ userId: 'user-1' })
  h.currentUser.mockResolvedValue({ emailAddresses: [{ emailAddress: email }] })
}
const aendern = () =>
  new NextRequest(`http://localhost/api/library/${LIB}/doc-translations`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ fileId: 'datei-1', locale: 'en', action: 'save', target: { kind: 'field', fieldKey: 'title' }, value: 'Titel' }),
  })
const lesen = () => new NextRequest(`http://localhost/api/library/${LIB}/doc-translations?fileId=datei-1`)
const frage = () => new NextRequest(`http://localhost/api/chat/${LIB}/queries/frage-1`)

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.clearAllMocks()
  h.loadDocTranslations.mockImplementation(async (_l: unknown, _f: string, canEdit: boolean) => ({ exists: true, canEdit }))
  h.getQueryLogById.mockResolvedValue(null)
  h.leseEintragFuerVerwaltung.mockResolvedValue({ queryId: 'frage-1', question: 'Was gilt?' })
  await rollenAnlegen()
})

describe('doc-translations', () => {
  it.each(NICHT_MITGESTALTEN)('%s liest mit canEdit=false und darf nicht aendern (403)', async (email) => {
    anmelden(email)
    expect(await (await uebersetzungenLesen(lesen(), libParams)).json()).toEqual({ exists: true, canEdit: false })
    expect((await uebersetzungAendern(aendern(), libParams)).status).toBe(403)
    expect(h.mutateDocTranslation).not.toHaveBeenCalled()
  })

  it.each([OWNER, CO])('%s liest mit canEdit=true und aendert', async (email) => {
    anmelden(email)
    expect(await (await uebersetzungenLesen(lesen(), libParams)).json()).toEqual({ exists: true, canEdit: true })
    expect((await uebersetzungAendern(aendern(), libParams)).status).toBe(200)
    expect(h.mutateDocTranslation).toHaveBeenCalledTimes(1)
  })
})

describe('Fragen-Log: pruefeVerwaltungsZugang (queries/admin, queries/invalidate)', () => {
  it.each(NICHT_MITGESTALTEN)('%s bekommt 403', async (email) => {
    anmelden(email)
    const zugang = await pruefeVerwaltungsZugang(LIB)
    expect(zugang.ok).toBe(false)
    if (!zugang.ok) expect(zugang.response.status).toBe(403)
  })

  it.each([OWNER, CO])('%s kommt durch', async (email) => {
    anmelden(email)
    const zugang = await pruefeVerwaltungsZugang(LIB)
    expect(zugang.ok).toBe(true)
  })
})

describe('Fragen-Log: GET queries/[queryId] (fremder Eintrag, Verwaltungssicht)', () => {
  it.each(NICHT_MITGESTALTEN)('%s bekommt 404 statt fremder Eintraege', async (email) => {
    anmelden(email)
    expect((await frageLesen(frage(), frageParams)).status).toBe(404)
    expect(h.leseEintragFuerVerwaltung).not.toHaveBeenCalled()
  })

  it.each([OWNER, CO])('%s liest den Eintrag', async (email) => {
    anmelden(email)
    const antwort = await frageLesen(frage(), frageParams)
    expect(antwort.status).toBe(200)
    expect(h.leseEintragFuerVerwaltung).toHaveBeenCalledWith(LIB, 'frage-1')
  })
})
