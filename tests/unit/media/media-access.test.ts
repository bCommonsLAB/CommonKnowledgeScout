/**
 * Welle O2: Rechtepruefung der lokalen Medienablage — wie die Lese-Routen der
 * Galerie (loadLibraryChatContext); der Inbox-Bereich ist nie oeffentlich.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  ctx: vi.fn(),
  coCreator: vi.fn(async () => false),
}))

vi.mock('@/lib/chat/loader', () => ({ loadLibraryChatContext: h.ctx }))
vi.mock('@/lib/repositories/library-members-repo', () => ({ isCoCreatorOrOwner: h.coCreator }))
vi.mock('@/lib/storage/inbox/inbox-provider-entry', () => ({
  inboxUsernameFromEmail: (e: string) => e.toLowerCase().replace(/[^a-z0-9._-]+/g, '-'),
}))

import { checkMediaAccess } from '@/lib/media/media-access'

const LIB = { library: { id: 'lib1' } }

beforeEach(() => {
  h.ctx.mockReset()
  h.coCreator.mockReset().mockResolvedValue(false)
})

describe('checkMediaAccess', () => {
  it('oeffentliche Library: Bilder ohne Anmeldung lesbar', async () => {
    h.ctx.mockResolvedValue(LIB)
    expect(await checkMediaAccess(['lib1', 'books', 'f', 'a.png'], '')).toEqual({ allowed: true })
    expect(h.ctx).toHaveBeenCalledWith('', 'lib1')
  })

  it('kein Kontext: ohne Anmeldung 401, mit Anmeldung 404', async () => {
    h.ctx.mockResolvedValue(null)
    expect(await checkMediaAccess(['lib1', 'books', 'f', 'a.png'], '')).toEqual({ allowed: false, status: 401 })
    expect(await checkMediaAccess(['lib1', 'books', 'f', 'a.png'], 'x@y.z')).toEqual({ allowed: false, status: 404 })
  })

  it('Pfad nur aus Library-Segment: 404', async () => {
    expect(await checkMediaAccess(['lib1'], 'x@y.z')).toEqual({ allowed: false, status: 404 })
    expect(h.ctx).not.toHaveBeenCalled()
  })

  it('Inbox: nie anonym, auch bei oeffentlicher Library', async () => {
    h.ctx.mockResolvedValue(LIB)
    expect(await checkMediaAccess(['lib1', 'inbox', 'alice-x.de', 'a.png'], '')).toEqual({ allowed: false, status: 401 })
  })

  it('Inbox: eigene Ablage ja, fremde nur als Owner/Co-Creator', async () => {
    h.ctx.mockResolvedValue(LIB)
    expect(await checkMediaAccess(['lib1', 'inbox', 'alice-x.de', 'a.png'], 'alice@x.de')).toEqual({ allowed: true })
    expect(await checkMediaAccess(['lib1', 'inbox', 'bob-x.de', 'a.png'], 'alice@x.de')).toEqual({ allowed: false, status: 404 })
    h.coCreator.mockResolvedValue(true)
    expect(await checkMediaAccess(['lib1', 'inbox', 'bob-x.de', 'a.png'], 'owner@x.de')).toEqual({ allowed: true })
    expect(h.coCreator).toHaveBeenCalledWith('lib1', 'owner@x.de')
  })
})
