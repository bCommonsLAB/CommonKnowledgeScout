// @vitest-environment jsdom
/** Eingang zu „Wer hat Zugriff?“ in der Verwaltung: fuer Owner und Begleitung, sonst nicht. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { t } from '@ks/i18n'

vi.mock('@ks/i18n/react', () => ({ useTranslation: () => ({ t: (k: string) => t('de', k), locale: 'de' }) }))
vi.mock('@ks/shell/react', () => ({ useActiveLibraryId: () => 'l 1' }))
vi.mock('@/components/settings/members-list', () => ({ MembersList: () => null }))
vi.mock('@/components/settings/readers-list', () => ({ ReadersList: () => null }))
vi.mock('@/components/settings/members-begleitung-liste', () => ({ MembersBegleitungListe: () => null }))

import MembersPage from '@/app/settings/public/members/page'

const antworte = (status: number, body: object) => vi.stubGlobal('fetch', async () => ({ ok: status < 400, status, json: async () => body }))
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('Verwaltung', () => {
  it.each(['voll', 'nur-prozessbegleitung'])('%s: Link zur Seite dieser Library', async (verwaltung) => {
    antworte(200, { members: [], verwaltung })
    render(<MembersPage />)
    expect((await screen.findByRole('link', { name: 'Wer hat Zugriff?' })).getAttribute('href')).toBe('/library/zugriff?library=l%201')
  })

  it('ohne Berechtigung: kein Link', async () => {
    antworte(403, {})
    render(<MembersPage />)
    expect(await screen.findByText('Keine Berechtigung')).toBeTruthy()
    expect(screen.queryByRole('link')).toBeNull()
  })
})
