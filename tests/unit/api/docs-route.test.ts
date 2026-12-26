import { mkdir, mkdtemp, rm, symlink, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { GET } from '@/app/docs/[...path]/route'

let app: string

const hole = (...path: string[]) =>
  GET(new NextRequest('http://localhost/docs/x'), { params: Promise.resolve({ path }) })

beforeAll(async () => {
  app = await mkdtemp(join(tmpdir(), 'ks-docs-'))
  await mkdir(join(app, 'public', 'docs', 'guide'), { recursive: true })
  await mkdir(join(app, 'public', 'docs-intern'), { recursive: true })
  await writeFile(join(app, 'public', 'docs', 'guide', 'start.html'), '<a href="weiter.html">Start</a>')
  await writeFile(join(app, 'public', 'docs', 'stil..neu.css'), 'body{}')
  await writeFile(join(app, 'public', 'docs-intern', 'intern.txt'), 'INTERN')
  await writeFile(join(app, 'intern.txt'), 'INTERN')
  await symlink(join(app, 'intern.txt'), join(app, 'public', 'docs', 'verknuepft.txt'))
  vi.stubEnv('KS_APP_DIR', app)
})

afterAll(async () => {
  vi.unstubAllEnvs()
  await rm(app, { recursive: true, force: true })
})

describe('GET /docs/*', () => {
  it('liefert Seiten mit und ohne Endung und passt relative Links an', async () => {
    for (const name of ['start', 'start.html']) {
      const res = await hole('guide', name)
      expect(res.status).toBe(200)
      expect(await res.text()).toContain('href="/docs/weiter.html"')
    }
  })

  it('liefert Dateien mit zwei Punkten im Namen', async () => {
    const res = await hole('stil..neu.css')
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('text/css')
  })

  it.each([
    [['..', '..', 'intern.txt']],
    [['../../intern.txt']],
    [['guide/../../../intern.txt']],
    [['..\\..\\intern.txt']],
    [['../docs-intern/intern.txt']],
    [['/intern.txt']],
    [['verknuepft.txt']],
    [['start.html\0']],
    [['guide', 'fehlt.html']],
  ])('antwortet mit 404, wenn die Datei nicht im Ordner liegt: %j', async (path) => {
    const res = await hole(...path)
    expect(res.status).toBe(404)
    expect(await res.text()).toBe('Documentation not found')
  })
})
