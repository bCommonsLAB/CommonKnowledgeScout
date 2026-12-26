// @vitest-environment node
/** `/api/storage/filesystem`: Jede Aktion endet am Ordner der Library. */
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
const h = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))

import { DELETE, GET, PATCH, POST } from '@/app/api/storage/filesystem/route'
import { LIB, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

const id = (pfad: string) => Buffer.from(pfad).toString('base64')
let wurzel: string
const rufe = (methode: string, rest: Record<string, string>, body?: BodyInit) => {
  const query = new URLSearchParams({ libraryId: LIB, ...rest })
  const anfrage = new NextRequest(`http://localhost/api/storage/filesystem?${query}`, { method: methode, ...(body ? { body } : {}) })
  return { GET, POST, PATCH, DELETE }[methode as 'GET'](anfrage)
}
const datei = (name: string) => { const f = new FormData(); f.set('file', new File(['neu'], name)); return f }

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  for (const m of ['log', 'warn', 'error', 'info', 'debug'] as const) vi.spyOn(console, m).mockImplementation(() => undefined)
  h.auth.mockResolvedValue({ userId: 'u' })
  h.currentUser.mockResolvedValue({ emailAddresses: [{ emailAddress: OWNER }], primaryEmailAddress: { emailAddress: OWNER } })
  wurzel = await mkdtemp(path.join(os.tmpdir(), 'ks-route-grenze-'))
  await mkdir(path.join(wurzel, 'lib', 'Größe'), { recursive: true })
  await writeFile(path.join(wurzel, 'fremd.md'), 'fremd')
  await writeFile(path.join(wurzel, 'lib', 'Größe', 'Teil..2.md'), 'innen')
  await symlink(path.join(wurzel, 'fremd.md'), path.join(wurzel, 'lib', 'link.md'))
  await symlink(wurzel, path.join(wurzel, 'lib', 'linkordner'))
  await rollenAnlegen({ type: 'local', path: path.join(wurzel, 'lib') })
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  await rm(wurzel, { recursive: true, force: true })
})

const innen = id('Größe/Teil..2.md')
const AKTIONEN: Array<[string, (fremd: string) => Promise<Response>]> = [
  ['list', (f) => rufe('GET', { action: 'list', fileId: f })],
  ['get', (f) => rufe('GET', { action: 'get', fileId: f })],
  ['binary', (f) => rufe('GET', { action: 'binary', fileId: f })],
  ['path', (f) => rufe('GET', { action: 'path', fileId: f })],
  ['createFolder', (f) => rufe('POST', { action: 'createFolder', fileId: f }, JSON.stringify({ name: 'neu' }))],
  ['upload', (f) => rufe('POST', { action: 'upload', fileId: f }, datei('neu.md'))],
  ['rename', (f) => rufe('PATCH', { action: 'rename', fileId: f }, JSON.stringify({ name: 'neu.md' }))],
  ['move Quelle', (f) => rufe('PATCH', { fileId: f, newParentId: 'root' })],
  ['move Ziel', (f) => rufe('PATCH', { fileId: innen, newParentId: f })],
  ['delete', (f) => rufe('DELETE', { fileId: f })],
]

describe.each(AKTIONEN)('%s', (_name, aktion) => {
  it.each(['..', '../fremd.md', 'Größe/../../fremd.md', 'linkordner', 'linkordner/fremd.md', 'link.md'])('weist %s ab', async (ziel) => {
    const antwort = await aktion(id(ziel))
    expect([400, 403]).toContain(antwort.status)
    expect(await antwort.text()).not.toContain(wurzel)
    expect(await readFile(path.join(wurzel, 'fremd.md'), 'utf8')).toBe('fremd')
    expect(await readFile(path.join(wurzel, 'lib', 'Größe', 'Teil..2.md'), 'utf8')).toBe('innen')
  })
})

describe('Namen und normale Faelle', () => {
  it.each(['../neu.md', '%2e%2e%2fneu.md', '..'])('weist den Namen %s ab', async (name) => {
    expect((await rufe('POST', { action: 'createFolder', fileId: 'root' }, JSON.stringify({ name }))).status).toBe(400)
    expect((await rufe('PATCH', { action: 'rename', fileId: innen }, JSON.stringify({ name }))).status).toBe(400)
  })

  it('laedt in einen Ordner mit sehr kurzem Namen', async () => {
    await mkdir(path.join(wurzel, 'lib', 'abc'))
    expect((await rufe('POST', { action: 'upload', fileId: id('abc') }, datei('x.md'))).status).toBe(200)
    expect(await readFile(path.join(wurzel, 'lib', 'abc', 'x.md'), 'utf8')).toContain('neu')
  })

  it('liest, legt an und verschiebt im Ordner', async () => {
    expect(await (await rufe('GET', { action: 'binary', fileId: innen })).text()).toBe('innen')
    expect((await rufe('POST', { action: 'upload', fileId: 'root' }, datei('Übung 100 %.md'))).status).toBe(200)
    expect((await rufe('PATCH', { fileId: innen, newParentId: 'root' })).status).toBe(200)
    expect(await readFile(path.join(wurzel, 'lib', 'Teil..2.md'), 'utf8')).toBe('innen')
  })
})
