/**
 * @fileoverview Pfad-Abgleich fuer die Middleware, ohne Clerk (Welle L7)
 *
 * Ersetzt Clerks `createRouteMatcher` in BEIDEN Anmelde-Modi, damit die
 * Middleware im Modus `lokal` keine Zeile von Clerk braucht (die Desktop-App
 * baut ohne Clerk, siehe `next.config.js`). Abgedeckt ist genau die Form, die
 * `src/middleware.ts` nutzt: ein fester Pfad, optional mit `(.*)` am Ende
 * („alles, was so beginnt"). Wie bei Clerk (path-to-regexp, `strict: false`)
 * zaehlt ein Schraegstrich am Ende nicht.
 *
 * Jede andere Form wirft schon beim Anlegen: kein stilles Nicht-Treffen.
 * Der Test `tests/unit/auth/route-matcher.test.ts` vergleicht mit Clerk.
 */

/** Was der Abgleich von einer Anfrage braucht (NextRequest erfuellt das) */
export interface RouteMatcherRequest {
  nextUrl: { pathname: string }
}

const ALLES_DAHINTER = '(.*)'
/** Erlaubte Zeichen eines festen Pfads: Buchstaben, Ziffern, `/`, `-`, `_`, `.` */
const FESTER_PFAD = /^\/[A-Za-z0-9/_.-]*$/

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Uebersetzt ein Muster in einen regulaeren Ausdruck; wirft bei unbekannter Form. */
export function musterZuRegExp(muster: string): RegExp {
  const offen = muster.endsWith(ALLES_DAHINTER)
  const fest = offen ? muster.slice(0, -ALLES_DAHINTER.length) : muster
  if (!FESTER_PFAD.test(fest)) {
    throw new Error(
      `Pfad-Muster "${muster}" wird nicht unterstuetzt. Erlaubt: fester Pfad, optional mit "${ALLES_DAHINTER}" am Ende.`
    )
  }
  const ohneSchraegstrich = fest.length > 1 && fest.endsWith('/') ? fest.slice(0, -1) : fest
  const kern = escapeRegExp(ohneSchraegstrich)
  return new RegExp(`^${kern}${offen ? '.*' : ''}\\/?$`, 'i')
}

/** Wie Clerks `createRouteMatcher(muster)`: trifft, wenn ein Muster passt. */
export function createRouteMatcher(muster: ReadonlyArray<string>): (req: RouteMatcherRequest) => boolean {
  const ausdruecke = muster.map(musterZuRegExp)
  return (req) => ausdruecke.some((ausdruck) => ausdruck.test(req.nextUrl.pathname))
}
