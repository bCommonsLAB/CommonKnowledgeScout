'use client'

import { useLibraryRole } from './use-library-role'

/**
 * Rechte des aktuellen Users in einer Library fuer die Knoepfe der Galerie.
 *
 * Quelle ist die Rolle vom Server (`accessRole` aus `GET /api/libraries`,
 * gelesen ueber `useLibraryRole`), nicht die blosse Tatsache, dass die Library
 * in der Liste steht: Dort stehen seit E14 auch Leserinnen (freigegebene
 * Zugriffsanfrage). Bis 20.12.2026 galt hier jede Person mit der Library in
 * der Liste als Owner und sah Publizieren und Loeschen.
 *
 * - `isOwner`: Gastgeben/Begleiten (Graph-Voreinstellung, Beziehungen neu
 *   berechnen) — nur Owner.
 * - `darfMitgestalten`: Mitreden (Publizieren, Loeschen, Status- und
 *   Sprachspalten) — Owner und Co-Creators, wie `isCoCreatorOrOwner` in den
 *   Routen `docs/publish`, `publish-bulk`, `docs/delete`.
 *
 * Nur fuer das Ein- und Ausblenden; die Routen pruefen selbst.
 */
export function useIsLibraryOwner(libraryId?: string) {
  const { role, isMember, isLoading } = useLibraryRole(libraryId)
  return {
    isOwner: role === 'owner',
    darfMitgestalten: isMember,
    isLoading,
  }
}
