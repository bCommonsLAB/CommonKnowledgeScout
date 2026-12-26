/**
 * `veroeffentlichung_setzen` fuer Co-Creators (Teil B, 25.12.2026): nur die
 * Website-Freigabe; der Owner setzt weiter alles. Rechte echt gegen die Attrappe.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
const h = vi.hoisted(() => ({ wer: '' }))
vi.mock('@/lib/mcp/tool-shared', async (original) => ({ ...(await original<object>()), mcpUserEmail: () => h.wer }))
vi.mock('@/lib/mcp/protokoll', async (original) => ({ ...(await original<object>()), mitProtokoll: (_: unknown, tun: () => unknown) => tun() }))
vi.mock('@/lib/library/library-datei-nachziehen', () => ({ libraryDateiNachSpeichern: vi.fn(async () => null) }))

import { registerWebsiteVeroeffentlichungTools } from '@/lib/mcp/tools-website-veroeffentlichung'
import { LibraryService } from '@/lib/services/library-service'
import { CO, LIB, OWNER, rollenAnlegen } from '../api/rollen-routen.fixtures'

type Antwort = { isError?: boolean; content: Array<{ text: string }> }
let setzen: (args: Record<string, unknown>) => Promise<Antwort>
registerWebsiteVeroeffentlichungTools({
  registerTool: (name: string, _: unknown, tun: typeof setzen) => { if (name === 'veroeffentlichung_setzen') setzen = tun },
} as never)
const pub = async () => (await LibraryService.getInstance().getUserLibraries(OWNER))[0].config?.publicPublishing

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.spyOn(console, 'log').mockImplementation(() => {})
  await rollenAnlegen({}, { publicPublishing: { isPublic: false, publicName: 'Raum', description: 'Ein Raum zum Testen' } })
})

describe('veroeffentlichung_setzen', () => {
  it('Co-Creator gibt die Website frei, gespeichert beim Owner', async () => {
    h.wer = CO
    const antwort = await setzen({ libraryId: LIB, slugName: 'raum', siteEnabled: true, siteLinkVisible: true })
    expect(antwort.isError).not.toBe(true)
    expect(JSON.parse(antwort.content[0].text).geaendert).toEqual(['siteEnabled', 'siteLinkVisible', 'slugName'])
    expect(await pub()).toMatchObject({ slugName: 'raum', siteEnabled: true, siteLinkVisible: true })
  })

  it.each([{ isPublic: true }, { publicName: 'Neu' }, { siteThemeLoeschen: true }])('Co-Creator: %j wird abgelehnt, auch mit erlaubten Feldern', async (fremd) => {
    h.wer = CO
    const antwort = await setzen({ libraryId: LIB, slugName: 'raum', ...fremd })
    expect(antwort.isError).toBe(true)
    expect(antwort.content[0].text).toContain('nur der Owner')
    expect((await pub())?.slugName).toBeUndefined()
  })

  it('Owner setzt weiter alles', async () => {
    h.wer = OWNER
    expect((await setzen({ libraryId: LIB, publicName: 'Neuer Name' })).isError).not.toBe(true)
    expect((await pub())?.publicName).toBe('Neuer Name')
  })
})
