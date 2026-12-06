/**
 * Contract-Test `templates` (Welle P1): dieselben Faelle ueber die Fassade
 * `TemplateRepository`, gegen MongoDB (Attrappe) und PostgreSQL (PGlite,
 * optional Server). Siehe `vertrag-treiber.ts`.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())
vi.mock('@/lib/db/postgres', async (original) => (await import('./pg-zustand')).postgresMitTestDatenbank(await original()))

import { TemplateRepository } from '@/lib/repositories/template-repo'
import type { TemplateDocument } from '@/lib/templates/template-types'
import { vertragsTreiber } from './vertrag-treiber'

type Neu = Omit<TemplateDocument, '_id' | 'createdAt' | 'updatedAt' | 'version'>
const NUTZER = 'owner@example.org'

function vorlage(name: string, libraryId: string, ueber: Partial<Neu> = {}): Neu {
  return {
    name, libraryId, user: NUTZER,
    metadata: { fields: [{ key: 'title', variable: 'title', description: 'Titel', rawValue: '{{title}}' }], rawFrontmatter: 'title: {{title}}' },
    systemprompt: 'Du bist ein Assistent.', markdownBody: '# {{title}}',
    ...ueber,
  } as Neu
}

const warte = () => new Promise((r) => setTimeout(r, 5))

describe.each(vertragsTreiber(['templates']))('templates: $name', (treiber) => {
  beforeAll(() => treiber.oeffnen(), 60_000)
  afterAll(() => treiber.schliessen())
  beforeEach(() => treiber.leeren())

  it('legt mit Kennung <libraryId>:<name> an und liest es unveraendert zurueck', async () => {
    const angelegt = await TemplateRepository.create(vorlage('session', 'lib-a', { creation: { supportedSources: [] } as unknown as Neu['creation'] }))
    expect(angelegt._id).toBe('lib-a:session')
    expect(angelegt.version).toBe(1)
    expect(await TemplateRepository.findById('session', 'lib-a', NUTZER)).toEqual(angelegt)
    expect(await TemplateRepository.findById('lib-a:session', 'lib-a', NUTZER)).toEqual(angelegt)
    expect(await TemplateRepository.exists('session', 'lib-a')).toBe(true)
    expect(await TemplateRepository.exists('session', 'lib-b')).toBe(false)
  })

  it('haelt die Library-Grenze; Admin sieht ueber sie hinweg', async () => {
    await TemplateRepository.create(vorlage('session', 'lib-a'))
    expect(await TemplateRepository.findById('lib-a:session', 'lib-b', NUTZER)).toBeNull()
    expect((await TemplateRepository.findById('lib-a:session', 'lib-b', NUTZER, true))?._id).toBe('lib-a:session')
    expect(await TemplateRepository.update('lib-a:session', 'lib-b', { systemprompt: 'x' }, NUTZER)).toBeNull()
    expect(await TemplateRepository.delete('lib-a:session', 'lib-b', NUTZER)).toBe(false)
  })

  it('listet je Library, neueste Aenderung zuerst; Admin listet alle', async () => {
    await TemplateRepository.create(vorlage('alt', 'lib-a'))
    await warte()
    await TemplateRepository.create(vorlage('anders', 'lib-b'))
    await warte()
    await TemplateRepository.create(vorlage('neu', 'lib-a'))
    expect((await TemplateRepository.findByLibraryId('lib-a', NUTZER)).map((t) => t.name)).toEqual(['neu', 'alt'])
    expect((await TemplateRepository.findByLibraryId('lib-a', NUTZER, true)).map((t) => t.name)).toEqual(['neu', 'anders', 'alt'])
  })

  it('filtert nach kind; Bestand ohne kind zaehlt als schema', async () => {
    await TemplateRepository.create(vorlage('ohne', 'lib-a'))
    await TemplateRepository.create(vorlage('schema', 'lib-a', { kind: 'schema' }))
    await TemplateRepository.create(vorlage('flow', 'lib-a', { kind: 'wizard' }))
    await TemplateRepository.create(vorlage('fremd', 'lib-b', { kind: 'wizard' }))
    const namen = async (kind: 'schema' | 'wizard') => (await TemplateRepository.findByLibraryIdAndKind('lib-a', kind)).map((t) => t.name).sort()
    expect(await namen('schema')).toEqual(['ohne', 'schema'])
    expect(await namen('wizard')).toEqual(['flow'])
  })

  it('aendert Felder, setzt updatedAt neu und behaelt den Rest', async () => {
    const angelegt = await TemplateRepository.create(vorlage('session', 'lib-a', { kind: 'schema' }))
    await warte()
    const geaendert = await TemplateRepository.update('session', 'lib-a', { systemprompt: 'Neu', markdownBody: '## neu' }, NUTZER)
    expect(geaendert).toMatchObject({ _id: 'lib-a:session', systemprompt: 'Neu', markdownBody: '## neu', kind: 'schema', version: 1 })
    expect(geaendert?.createdAt).toEqual(angelegt.createdAt)
    expect(geaendert!.updatedAt.getTime()).toBeGreaterThan(angelegt.updatedAt.getTime())
    expect(await TemplateRepository.findById('session', 'lib-a', NUTZER)).toEqual(geaendert)
    expect(await TemplateRepository.update('fehlt', 'lib-a', { systemprompt: 'x' }, NUTZER)).toBeNull()
  })

  it('verweigert einen zweiten Eintrag mit gleichem Namen in der Library', async () => {
    await TemplateRepository.create(vorlage('session', 'lib-a'))
    await expect(TemplateRepository.create(vorlage('session', 'lib-a'))).rejects.toThrow()
    await TemplateRepository.create(vorlage('session', 'lib-b'))
    expect(await TemplateRepository.findByLibraryId('lib-b', NUTZER)).toHaveLength(1)
  })

  it('loescht und meldet, was es nicht gab', async () => {
    await TemplateRepository.create(vorlage('session', 'lib-a'))
    expect(await TemplateRepository.delete('session', 'lib-a', NUTZER)).toBe(true)
    expect(await TemplateRepository.findById('session', 'lib-a', NUTZER)).toBeNull()
    expect(await TemplateRepository.delete('session', 'lib-a', NUTZER)).toBe(false)
  })
})
