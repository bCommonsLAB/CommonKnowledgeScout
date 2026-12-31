// @vitest-environment jsdom
/** Schalter `showDetailQuestions`: blendet Fragefeld und Story-Knopf der Detailansicht gemeinsam aus. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'

const h = vi.hoisted(() => ({ gallery: undefined as { showDetailQuestions?: boolean } | undefined }))
vi.mock('@ks/i18n/react', () => ({ useTranslation: () => ({ t: (k: string) => k, locale: 'de' }) }))
vi.mock('@ks/shell/react', () => ({ useLibraries: () => [{ id: 'l1', config: { chat: { gallery: h.gallery } } }] }))
vi.mock('../../../../../packages/module-explorer/src/gallery/hooks/use-library-role', () => ({ useLibraryRole: () => ({ isMember: false, isSignedIn: false }) }))
vi.mock('../../../../../packages/module-explorer/src/gallery/contexts/gallery-host-context', () => ({ useInstanz: () => ({}) }))
vi.mock('../../../../../packages/module-explorer/src/gallery/components/source-comments-panel', () => ({ SourceCommentsPanel: () => null }))
vi.mock('../../../../../packages/module-explorer/src/gallery/components/stueck-personen', () => ({ StueckPersonenZeile: () => null }))
vi.mock('../../../../../packages/module-explorer/src/gallery/components/detail-overlay/detail-body', () => ({ DetailBody: () => <p>Inhalt</p> }))
vi.mock('../../../../../packages/module-explorer/src/gallery/components/detail-overlay/detail-kopf', () => ({
  DetailKopf: (p: { storyModusVerfuegbar: boolean }) => <p>{p.storyModusVerfuegbar ? 'Story-Knopf' : 'ohne Story'}</p>,
}))
vi.mock('../../../../../packages/module-explorer/src/gallery/components/detail-overlay/seiten-sprung', () => ({ useSeitenSprung: () => {} }))
vi.mock('../../../../../packages/module-explorer/src/gallery/components/detail-overlay/use-bewertung', () => ({ useBewertung: () => ({ ratingActive: false }) }))
vi.mock('../../../../../packages/module-explorer/src/gallery/components/detail-overlay/use-doc-meta', () => ({ useDocMeta: () => ({ docMeta: {}, isDocMetaReady: true, sessionUrl: null }) }))

const { DetailOverlay } = await import("../../../../../packages/module-explorer/src/gallery/components/detail-overlay")

const zeige = (showDetailQuestions?: boolean, story = true) => {
  h.gallery = { showDetailQuestions }
  const props = { open: true, onClose: () => {}, libraryId: 'l1', fileId: 'f1', viewType: 'refurbedDevice', detailRenderers: {}, storyModusVerfuegbar: story, fusszone: <p>Fragefeld</p> }
  render(<DetailOverlay {...(props as unknown as ComponentProps<typeof DetailOverlay>)} />)
}
afterEach(cleanup)

describe('DetailOverlay / showDetailQuestions', () => {
  it.each([undefined, true])('%s: Fragefeld und Story-Knopf sichtbar', (wert) => {
    zeige(wert)
    expect(screen.getByText('Fragefeld')).toBeTruthy()
    expect(screen.getByText('Story-Knopf')).toBeTruthy()
  })
  it('false: beides weg, der Inhalt bleibt', () => {
    zeige(false)
    expect(screen.queryByText('Fragefeld')).toBeNull()
    expect(screen.getByText('ohne Story')).toBeTruthy()
    expect(screen.getByText('Inhalt')).toBeTruthy()
  })
  it('schaltet den Story-Knopf nie ein, wo es keinen Story-Modus gibt', () => {
    zeige(true, false)
    expect(screen.getByText('ohne Story')).toBeTruthy()
  })
})
