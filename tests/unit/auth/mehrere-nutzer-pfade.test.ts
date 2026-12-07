/**
 * Welle O3: Pfade, die mehrere Nutzer voraussetzen. Die Middleware weist sie
 * im Modus `lokal` ab; alles andere bleibt erreichbar.
 */
import { describe, expect, it } from 'vitest'
import { brauchtMehrereNutzer } from '@/lib/auth/mehrere-nutzer-pfade'

describe('brauchtMehrereNutzer', () => {
  it.each([
    '/api/libraries/abc/members',
    '/api/libraries/abc/invites/xyz',
    '/api/libraries/abc/access-requests',
    '/api/libraries/invites/token-1',
    '/api/member-invites/token-1',
    '/api/user/accept-pending-invites',
    '/api/libraries/abc/public',
    '/api/libraries/abc/website-image',
    '/api/public/libraries/slug/contact',
    '/api/mcp',
    '/api/mcp/tools',
    '/api/account/mcp-key',
    '/api/account/storage-connections/1',
    '/api/account/video-login',
    '/api/submissions',
    '/api/submissions/42/promote',
    '/settings/public',
    '/settings/account',
    '/invite/abc',
    '/sign-in',
    '/library/inbox',
  ])('%s: nur mit mehreren Nutzern', (pfad) => {
    expect(brauchtMehrereNutzer(pfad)).toBe(true)
  })

  it.each([
    '/library',
    '/library/gallery',
    '/settings',
    '/settings/secretary',
    '/api/libraries',
    '/api/libraries/abc',
    '/api/library/abc/favorites',
    '/api/public/libraries',
    '/api/external/jobs/worker',
    '/api/storage/filesystem',
    '/api/mcp-hilfe',
    '/api/account',
  ])('%s: auch lokal erreichbar', (pfad) => {
    expect(brauchtMehrereNutzer(pfad)).toBe(false)
  })
})
