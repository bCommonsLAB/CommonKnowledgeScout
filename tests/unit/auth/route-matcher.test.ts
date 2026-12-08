/**
 * Eigener Pfad-Abgleich der Middleware (Welle L7) gegen Clerks
 * `createRouteMatcher`: Fuer alle Muster aus `src/middleware.ts` muessen beide
 * dieselben Pfade treffen, sonst aendert sich auf dem Server, was oeffentlich ist.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRouteMatcher as clerkMatcher } from '@clerk/nextjs/server'
import { createRouteMatcher, musterZuRegExp } from '@/lib/auth/route-matcher'

/** Die Muster, die `src/middleware.ts` an `createRouteMatcher([...])` uebergibt */
function musterAusMiddleware(): string[] {
  const quelle = readFileSync(join(process.cwd(), 'src/middleware.ts'), 'utf8')
  const block = quelle.match(/const isPublicRoute = createRouteMatcher\(\[([\s\S]*?)\]\)/)
  if (!block) throw new Error('isPublicRoute nicht gefunden — Aufbau von src/middleware.ts geaendert?')
  return [...block[1].matchAll(/^\s*'([^']+)'/gm)].map((t) => t[1])
}

const PFADE = [
  '/', '', '/library', '/docs', '/docs/', '/docs/a/b', '/docsx', '/DOCS/x', '/explore/sfscon', '/api/public/x',
  '/api/publicx', '/api/llm-models', '/api/markdown/render', '/info', '/sign-in', '/sign-in/sso-callback',
  '/sign-up/x', '/invite/abc', '/public/testimonial/x', '/public', '/settings', '/api/chat/x/docs', '//',
]

describe('Pfad-Abgleich ohne Clerk', () => {
  const muster = musterAusMiddleware()

  it('liest die Muster der Middleware', () => {
    expect(muster).toContain('/')
    expect(muster).toContain('/explore(.*)')
    expect(muster.length).toBeGreaterThan(5)
  })

  it('trifft fuer jedes Muster der Middleware dieselben Pfade wie Clerk', () => {
    for (const m of muster) {
      const eigen = createRouteMatcher([m])
      const clerk = clerkMatcher([m])
      for (const pfad of PFADE) {
        const req = { nextUrl: { pathname: pfad } }
        // Clerk erwartet einen NextRequest; fuer den Abgleich zaehlt nur nextUrl.pathname
        expect(eigen(req), `${m} gegen "${pfad}"`).toBe(clerk(req as unknown as Parameters<typeof clerk>[0]))
      }
    }
  })

  it('weist unbekannte Formen laut ab', () => {
    expect(() => musterZuRegExp('/x/:id')).toThrow(/nicht unterstuetzt/)
    expect(() => musterZuRegExp('docs(.*)')).toThrow(/nicht unterstuetzt/)
    expect(() => musterZuRegExp('/a(.*)/b')).toThrow(/nicht unterstuetzt/)
  })
})
