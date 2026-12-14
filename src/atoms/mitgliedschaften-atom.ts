/**
 * @fileoverview Wie viele Libraries der Server fuer die angemeldete Person meldet (14.12.2026).
 *
 * @description
 * Die Library-Liste im Browser (`librariesAtom`) ist kein Beleg fuer
 * Mitgliedschaft: Auf einer Explore-Seite legt die Galerie die angezeigte
 * Library hinein, auch fuer Besucher, die dort nichts zu sagen haben. Die Rolle
 * (`useUserRole`) zaehlt deshalb, was `GET /api/libraries` fuer die Person
 * liefert. `null` = noch nicht geladen.
 */

import { atom } from 'jotai'

export const mitgliedschaftenAtom = atom<number | null>(null)
mitgliedschaftenAtom.debugLabel = 'mitgliedschaftenAtom'
