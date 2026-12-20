// @vitest-environment jsdom

/**
 * Sicherheitswelle „Rollen-Rest" (20.12.2026): Die Knoepfe der Galerie
 * (Publizieren, Loeschen, Sammelaktionen, Status- und Sprachspalten) richten
 * sich nach der Rolle vom Server (`accessRole` aus `GET /api/libraries`), nicht
 * danach, ob die Library in der Liste steht. Leserinnen stehen dort auch.
 */
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

const h = vi.hoisted(() => ({ libraries: [] as Array<{ id: string; accessRole?: string }> }))
vi.mock('@ks/shell/react', () => ({ useLibraries: () => h.libraries }))
vi.mock('@ks/module-explorer/gallery/contexts/gallery-viewer-context', () => ({
  useGalleryViewer: () => ({ isLoaded: true, isSignedIn: true, email: 'person@example.org' }),
}))

import { useIsLibraryOwner } from '@ks/module-explorer/gallery/hooks/use-is-library-owner'

function rechte(accessRole: string | undefined, inListe = true) {
  h.libraries = inListe ? [{ id: 'lib-a', accessRole }] : []
  return renderHook(() => useIsLibraryOwner('lib-a')).result.current
}

describe('useIsLibraryOwner: Knoepfe nach Stufe', () => {
  it('eigene Library (ohne accessRole) ist Owner und gestaltet mit', () => {
    expect(rechte(undefined)).toMatchObject({ isOwner: true, darfMitgestalten: true })
    expect(rechte('owner')).toMatchObject({ isOwner: true, darfMitgestalten: true })
  })

  it('Co-Creator gestaltet mit, ist aber nicht Owner', () => {
    expect(rechte('co-creator')).toMatchObject({ isOwner: false, darfMitgestalten: true })
  })

  it.each(['reader', 'moderator', 'contributor'])('%s sieht keine Knoepfe, obwohl die Library in der Liste steht', (rolle) => {
    expect(rechte(rolle)).toMatchObject({ isOwner: false, darfMitgestalten: false })
  })

  it('fremde Library: nichts', () => {
    expect(rechte(undefined, false)).toMatchObject({ isOwner: false, darfMitgestalten: false })
  })
})
