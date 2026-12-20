/**
 * Sicherheitswelle `isModeratorOrOwner` (20.12.2026):
 * - Gruppe A: Entwuerfe sieht, wer mitgestaltet (`canSeeDrafts`, Entwurfs-
 *   Pruefung in `doc-meta`). Das Geheimnis `testimonialWriteKey` einer
 *   oeffentlichen Library bleibt bei Owner und Moderation (Gruppe B).
 * - Gruppe C: Libraries mit Anmeldepflicht lesen Owner, aktive Mitglieder
 *   jeder Rolle und Leserinnen mit freigegebener Anfrage (`loader`,
 *   `access-check`); fremde Personen nicht.
 * Rechte echt gegen die Mongo-Attrappe.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/mongodb-service', async () => (await import('../db/mongo-attrappe')).mongoServiceAttrappe())

const h = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn(), getByFileIds: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }))
vi.mock('@/lib/repositories/vector-repo', () => ({ getByFileIds: h.getByFileIds }))
vi.mock('@/lib/repositories/index-ort', () => ({ indexOrtFuer: () => ({ art: 'attrappe' }) }))
vi.mock('@/lib/library-access/access-check-cache', () => ({ getCachedResult: () => null, setCachedResult: () => undefined }))

import { canSeeDrafts } from '@/lib/chat/publication-filter'
import { loadPublicLibraryById } from '@/lib/chat/loader'
import { GET as docMeta } from '@/app/api/chat/[libraryId]/doc-meta/route'
import { GET as zugangPruefen } from '@/app/api/libraries/[id]/access-check/route'
import { CO, LESERIN, LIB, MITWIRKEND, MODERATION, NICHT_MITGESTALTEN, OWNER, rollenAnlegen } from './rollen-routen.fixtures'

const FREMD = 'fremd@example.org'
const OEFFENTLICH_MIT_ANMELDUNG = {
  publicPublishing: { isPublic: true, requiresAuth: true, slugName: 'lib-a', publicName: 'Lib A' },
  // Schon migriert: Sonst schreibt `migrateLibraryConfig` die Library ins Konto
  // der besuchenden Person (eigener Befund, siehe PR) und verfaelscht die Rollen.
  chat: { embeddings: { dimensions: 1024 }, vectorStore: { collectionName: 'doc_meta_lib_a' } },
}

function anmelden(email: string): void {
  h.auth.mockResolvedValue({ userId: 'user-1' })
  h.currentUser.mockResolvedValue({ emailAddresses: [{ emailAddress: email }] })
}
function dokument(status: 'draft' | 'published'): void {
  h.getByFileIds.mockResolvedValue(new Map([[
    'datei-1',
    { fileId: 'datei-1', fileName: 'a.md', docMetaJson: { publication: { status }, testimonialWriteKey: 'geheim' } },
  ]]))
}
async function docMetaAls(email: string): Promise<{ exists: boolean; docMetaJson?: Record<string, unknown> }> {
  anmelden(email)
  const antwort = await docMeta(
    new NextRequest(`http://localhost/api/chat/${LIB}/doc-meta?fileId=datei-1`),
    { params: Promise.resolve({ libraryId: LIB }) },
  )
  return antwort.json()
}

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'mongodb')
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.clearAllMocks()
  await rollenAnlegen({}, OEFFENTLICH_MIT_ANMELDUNG)
})

describe('canSeeDrafts', () => {
  it('Owner und Co-Creator sehen Entwuerfe, alle anderen nicht', async () => {
    expect(await canSeeDrafts(LIB, OWNER)).toBe(true)
    expect(await canSeeDrafts(LIB, CO)).toBe(true)
    for (const email of [...NICHT_MITGESTALTEN, FREMD]) expect(await canSeeDrafts(LIB, email)).toBe(false)
    expect(await canSeeDrafts(LIB, null)).toBe(false)
  })
})

describe('GET doc-meta', () => {
  it.each(NICHT_MITGESTALTEN)('Entwurf ist fuer %s nicht vorhanden', async (email) => {
    dokument('draft')
    expect((await docMetaAls(email)).exists).toBe(false)
  })

  it('Co-Creator sieht den Entwurf, aber nicht das Moderations-Geheimnis', async () => {
    dokument('draft')
    const antwort = await docMetaAls(CO)
    expect(antwort.exists).toBe(true)
    expect(antwort.docMetaJson).not.toHaveProperty('testimonialWriteKey')
  })

  it('Owner sieht Entwurf und Geheimnis', async () => {
    dokument('draft')
    expect((await docMetaAls(OWNER)).docMetaJson).toHaveProperty('testimonialWriteKey', 'geheim')
  })

  it('Moderation sieht das Geheimnis an publizierten Dokumenten, Leserin nicht', async () => {
    dokument('published')
    expect((await docMetaAls(MODERATION)).docMetaJson).toHaveProperty('testimonialWriteKey', 'geheim')
    expect((await docMetaAls(LESERIN)).docMetaJson).not.toHaveProperty('testimonialWriteKey')
  })
})

describe('Library mit Anmeldepflicht lesen', () => {
  it.each([OWNER, CO, MODERATION, MITWIRKEND, LESERIN])('loader: %s liest', async (email) => {
    expect(await loadPublicLibraryById(LIB, email)).not.toBeNull()
  })

  it('loader: fremde Person liest nicht', async () => {
    expect(await loadPublicLibraryById(LIB, FREMD)).toBeNull()
  })

  it.each([CO, MITWIRKEND, LESERIN])('access-check: %s hat Zugang, ist aber keine Moderation', async (email) => {
    anmelden(email)
    const antwort = await zugangPruefen(new NextRequest(`http://localhost/api/libraries/${LIB}/access-check`), { params: Promise.resolve({ id: LIB }) })
    expect(await antwort.json()).toMatchObject({ hasAccess: true, status: 'approved' })
  })

  it('access-check: Moderation ist Moderation, fremde Person hat keinen Zugang', async () => {
    const pruefen = async (email: string) => {
      anmelden(email)
      return (await zugangPruefen(new NextRequest(`http://localhost/api/libraries/${LIB}/access-check`), { params: Promise.resolve({ id: LIB }) })).json()
    }
    expect(await pruefen(MODERATION)).toEqual({ hasAccess: true, isOwnerOrModerator: true })
    expect(await pruefen(FREMD)).toMatchObject({ hasAccess: false })
  })
})
