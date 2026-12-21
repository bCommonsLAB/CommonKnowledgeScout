/**
 * Sicherheitswelle „Rollen-Rest" (20.12.2026), Owner-Entscheid: Vorlagen sind
 * Begleiten (Stufe `einrichten`, derzeit nur Owner) — wie `vorlage_schreiben`
 * und `vorlage_uebernehmen` auf der Bruecke. Lesen darf, wer die Library lesen
 * darf; fremde Personen nur bei oeffentlichen Libraries.
 * Vorher verlangte Schreiben nur den Speicher-Zugang (Lesezugang).
 * Rechte echt gegen die Mongo-Attrappe; Speicher und Schreibweg gemockt.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  currentUser: vi.fn(),
  legeVorlageAn: vi.fn(),
  aendereVorlage: vi.fn(),
  loescheVorlage: vi.fn(),
  importieren: vi.fn(),
  exportieren: vi.fn(),
}))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/storage/server-provider', () => ({ getServerProvider: vi.fn(async () => ({})) }))
vi.mock('@/lib/templates/template-schreibweg', () => ({
  VorlagenDateiKonflikt: class extends Error {},
  legeVorlageAn: h.legeVorlageAn,
  aendereVorlage: h.aendereVorlage,
  loescheVorlage: h.loescheVorlage,
}))
vi.mock('@/lib/templates/template-service-mongodb', () => ({ listTemplatesFromMongoDB: vi.fn(async () => []) }))
vi.mock('@/lib/repositories/template-repo', () => ({ TemplateRepository: { exists: vi.fn(async () => false) } }))
vi.mock('@/lib/templates/template-import-export', () => ({
  importTemplateFromStorage: h.importieren,
  listTemplatesInStorage: vi.fn(async () => []),
  exportTemplateToStorage: h.exportieren,
}))

import { DELETE, GET, POST, PUT } from '@/app/api/templates/route'
import { POST as importieren } from '@/app/api/templates/import/route'
import { POST as exportieren } from '@/app/api/templates/export/route'
import { BEGLEITUNG, CO, LESERIN, LIB, MITWIRKEND, MODERATION, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

const FREMD = 'fremd@example.org'
const URL_BASIS = 'http://localhost/api/templates'

function anmelden(email: string): void {
  h.auth.mockResolvedValue({ userId: 'user-1' })
  h.currentUser.mockResolvedValue({ emailAddresses: [{ emailAddress: email }] })
}
function json(methode: string, pfad: string, body: unknown): NextRequest {
  return new NextRequest(`${URL_BASIS}${pfad}`, { method: methode, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
}

/** Alle schreibenden Aufrufe; jeder liefert die Antwort der Route. */
const SCHREIBEN: Array<[string, () => Promise<Response>]> = [
  ['POST anlegen', () => POST(json('POST', '', { name: 'neu', libraryId: LIB }))],
  ['PUT aendern', () => PUT(json('PUT', '', { templateId: 'vorlage', libraryId: LIB, systemprompt: 'x' }))],
  ['DELETE loeschen', () => DELETE(new NextRequest(`${URL_BASIS}?templateId=vorlage&libraryId=${LIB}`, { method: 'DELETE' }))],
  ['POST import', () => importieren(json('POST', '/import', { fileName: 'v.md', libraryId: LIB }))],
  ['POST export', () => exportieren(json('POST', '/export', { templateId: 'vorlage', libraryId: LIB }))],
]

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.clearAllMocks()
  h.legeVorlageAn.mockResolvedValue({ name: 'neu' })
  h.aendereVorlage.mockResolvedValue({ name: 'vorlage' })
  h.loescheVorlage.mockResolvedValue(true)
  h.importieren.mockResolvedValue({ ok: true })
  h.exportieren.mockResolvedValue({ ok: true })
  await rollenAnlegen()
})

describe('Vorlagen schreiben: nur Stufe einrichten (Owner und Prozessbegleitung, BR6)', () => {
  it.each(SCHREIBEN)('%s: Owner darf', async (_name, aufruf) => {
    anmelden(OWNER)
    expect((await aufruf()).status).toBe(200)
  })

  it.each(SCHREIBEN)('%s: Prozessbegleitung darf', async (_name, aufruf) => {
    anmelden(BEGLEITUNG)
    expect((await aufruf()).status).toBe(200)
  })

  describe.each([CO, MODERATION, MITWIRKEND, LESERIN])('%s', (email) => {
    it.each(SCHREIBEN)('%s: 403 mit Stufe, nichts geschrieben', async (_name, aufruf) => {
      anmelden(email)
      const antwort = await aufruf()
      expect(antwort.status).toBe(403)
      expect(await antwort.json()).toMatchObject({ code: 'stufe_einrichten' })
      for (const f of [h.legeVorlageAn, h.aendereVorlage, h.loescheVorlage, h.importieren, h.exportieren]) expect(f).not.toHaveBeenCalled()
    })
  })

  it('fremde Person: 403 ohne Hinweis auf die Library', async () => {
    anmelden(FREMD)
    const antwort = await SCHREIBEN[0][1]()
    expect(antwort.status).toBe(403)
    expect(await antwort.json()).toEqual({ error: 'Kein Zugriff auf diese Library' })
  })
})

describe('Vorlagen lesen', () => {
  const lesen = () => GET(new NextRequest(`${URL_BASIS}?libraryId=${LIB}`))

  it.each([OWNER, CO, MODERATION, MITWIRKEND, LESERIN])('%s liest', async (email) => {
    anmelden(email)
    expect((await lesen()).status).toBe(200)
  })

  it('fremde Person liest eine nicht oeffentliche Library nicht', async () => {
    anmelden(FREMD)
    expect((await lesen()).status).toBe(403)
  })

  it('fremde Person liest eine oeffentliche Library (Erfassung fuer Einreichungen)', async () => {
    await rollenAnlegen({}, { publicPublishing: { isPublic: true, slugName: 'lib-a', publicName: 'Lib A' } })
    anmelden(FREMD)
    expect((await lesen()).status).toBe(200)
  })
})
