/**
 * @fileoverview Antwort von `bibliotheken_auflisten`: eigene UND geteilte Libraries (Vorhaben 5, BR1).
 *
 * Vorher listete die Bruecke nur eigene Libraries (`getUserLibraries`); alle
 * anderen Werkzeuge nahmen aber auch geteilte an. Ein Co-Creator fand seine
 * Library also nicht (Analyse 2.130.0, B5). Jetzt dieselben Quellen wie der
 * Fern-Aufruf `libraries.meine` (`librariesDerPerson`): eigene als `owner`,
 * Co-Creator-Mitgliedschaften als `co-creator`, genehmigte Zugriffsanfragen
 * als `reader`. Dazu je Library die Stufen, die die Person dort hat (wie die
 * Weiche sie prueft, `werkzeug-rechte.ts`).
 *
 * BR6: Ein Co-Creator mit Zusatz Prozessbegleitung bleibt `rolle: co-creator`,
 * bekommt die Stufe `einrichten` und das Feld `prozessbegleitung: true` —
 * gefragt ueber dieselbe Pruefung wie die Weiche (`darfEinrichten`).
 *
 * Slugs nur fuer eigene Libraries, wie bisher: `[[@slug/…]]` loest nur eigene
 * Libraries auf (`bestimmeSlugs` ueber `getUserLibraries`), und ein gleicher
 * Name einer geteilten Library soll den Slug einer eigenen nicht kippen.
 */
import 'server-only'
import { bestimmeSlugs } from '@/lib/library-adresse/slug'
import { LibraryService } from '@/lib/services/library-service'
import { darfEinrichten } from '@/lib/repositories/library-prozessbegleitung'
import type { Library } from '@/types/library'
import { archivpflegeAktiv } from './archivpflege'
import { BUERO_SPEICHERTYP } from './geraete-werkzeuge'
import type { LibraryStufe } from './werkzeug-rechte'

export type ListenRolle = 'owner' | 'co-creator' | 'reader'

/** Stufen je Rolle; `einrichten` hat ausser dem Owner nur die Prozessbegleitung (`STUFEN_PROZESSBEGLEITUNG`). */
export const STUFEN_JE_ROLLE: Readonly<Record<ListenRolle, readonly LibraryStufe[]>> = {
  owner: ['lesen', 'mitgestalten', 'einrichten', 'owner'],
  'co-creator': ['lesen', 'mitgestalten'],
  reader: ['lesen'],
}

/** Co-Creator mit Zusatz Prozessbegleitung (BR6): redet mit und haelt den Rahmen, gibt nie Gast. */
export const STUFEN_PROZESSBEGLEITUNG: readonly LibraryStufe[] = ['lesen', 'mitgestalten', 'einrichten']

const SLUG_NUR_EIGENE = 'geteilte Library: [[@slug/…]] verweist nur auf eigene Libraries'

function grunddaten(library: Library, rolle: ListenRolle) {
  return {
    id: library.id,
    name: library.label,
    rolle,
    stufen: STUFEN_JE_ROLLE[rolle],
    archivpflege: archivpflegeAktiv(library),
    // Welle H6: helfer = Dateien bei den Helfern (Buero-Library); manche Werkzeuge laufen dann auf einem Geraet.
    dateienLiegen: library.type === BUERO_SPEICHERTYP ? 'helfer' : 'web',
  }
}

export async function bibliothekenDerPerson(userEmail: string) {
  const service = LibraryService.getInstance()
  const eigene = await service.getUserLibraries(userEmail)
  const geteilte = await service.getSharedLibrariesForUser(userEmail)
  // Wunschliste 8 (G1): Slugs ueber die GANZE eigene Liste bestimmen — Kollisionen werden benannt.
  const slugs = new Map(bestimmeSlugs(eigene).map((eintrag) => [eintrag.libraryId, eintrag]))
  return [
    ...eigene.map((library) => {
      const eintrag = slugs.get(library.id)
      return {
        ...grunddaten(library, 'owner'),
        slug: eintrag?.slug ?? null,
        slugHerkunft: eintrag?.herkunft ?? null,
        ...(eintrag?.konflikt ? { slugKonflikt: eintrag.konflikt } : {}),
        ...(eintrag && eintrag.frueher.length > 0 ? { frueherSlugs: eintrag.frueher } : {}),
      }
    }),
    ...(await Promise.all(geteilte.map(async (library) => {
      const begleitet = library.accessRole === 'co-creator' && (await darfEinrichten(library.id, userEmail))
      return {
        ...grunddaten(library, library.accessRole),
        ...(begleitet ? { stufen: STUFEN_PROZESSBEGLEITUNG, prozessbegleitung: true } : {}),
        slug: null,
        slugHerkunft: null,
        slugHinweis: SLUG_NUR_EIGENE,
      }
    }))),
  ]
}
