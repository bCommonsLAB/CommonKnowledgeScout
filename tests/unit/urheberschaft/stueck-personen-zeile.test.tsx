// @vitest-environment jsdom
/** Welle Z1, Teil B: Die Zeile zeigt Namen fuer Mitglieder; andere fragen nicht einmal an. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

const h = vi.hoisted(() => ({ isMember: true, fetch: vi.fn() }))
const instanz = vi.hoisted(() => ({ fetch: (...a: unknown[]) => h.fetch(...a) }))
vi.mock('../../../packages/module-explorer/src/gallery/hooks/use-library-role', () => ({ useLibraryRole: () => ({ isMember: h.isMember }) }))
vi.mock('../../../packages/module-explorer/src/gallery/contexts/gallery-host-context', () => ({ useInstanz: () => instanz }))

import { StueckPersonenZeile } from '../../../packages/module-explorer/src/gallery/components/stueck-personen'

const antworte = (body: unknown, status = 200) => h.fetch.mockResolvedValue(new Response(JSON.stringify(body), { status }))
const zeile = <StueckPersonenZeile libraryId="lib" fileId="d1" fileName="a.pdf" />
afterEach(() => { cleanup(); vi.clearAllMocks(); h.isMember = true })

describe('StueckPersonenZeile', () => {
  it('nennt Personen und sagt ehrlich, was fehlt', async () => {
    antworte({ hochgeladen: { stand: 'bekannt', name: 'Anna Beispiel' }, aufbereitet: { stand: 'unbekannt' } })
    render(zeile)
    expect((await screen.findByText(/Anna Beispiel/)).textContent).toBe('Uploaded by Anna Beispiel · Prepared by unknown')
    cleanup()
    antworte({ hochgeladen: { stand: 'unbekannt' }, aufbereitet: { stand: 'noch_nicht' } })
    render(zeile)
    expect((await screen.findByText(/Uploaded/)).textContent).toBe('Uploaded by unknown · not prepared yet')
  })
  it('Fehler wird gezeigt, nicht als „nicht bekannt“ ausgegeben', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    antworte({}, 500)
    render(zeile)
    expect(await screen.findByText(/Could not load/)).toBeTruthy()
  })
  it('wer kein Mitglied ist, sieht nichts und fragt nichts an', () => {
    h.isMember = false
    expect(render(zeile).container.textContent).toBe('')
    expect(h.fetch).not.toHaveBeenCalled()
  })
})
