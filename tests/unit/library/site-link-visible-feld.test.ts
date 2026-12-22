/**
 * Welle BR8: der Schalter `publicPublishing.siteLinkVisible` — Merge wie die
 * anderen Schalter (`undefined` bleibt), Aenderung wird gemeldet, und er ist
 * ein Owner-Feld (Gastgeben: bestimmt, wer zuschaut), kein Begleiten.
 */
import { describe, it, expect } from 'vitest'
import { geaenderteFelder, mergePublicPublishing } from '@/lib/services/public-publishing-validation'
import { geaenderteOwnerFelder } from '@/lib/library-access/einrichten-felder'
import { veroeffentlichungSicht } from '@/lib/mcp/tools-website-veroeffentlichung'
import type { Library } from '@/types/library'

const ALT = { slugName: 'wir', publicName: 'Wir', description: 'Ein Raum', isPublic: false, siteEnabled: true }

describe('siteLinkVisible', () => {
  it('Merge: fehlend bleibt fehlend, gesetzt wird gemeldet', () => {
    const unveraendert = mergePublicPublishing(ALT, {}, 'Wir')
    expect(unveraendert.siteLinkVisible).toBeUndefined()
    const an = mergePublicPublishing(unveraendert, { siteLinkVisible: true }, 'Wir')
    expect(an.siteLinkVisible).toBe(true)
    expect(geaenderteFelder(unveraendert, an)).toEqual(['siteLinkVisible'])
    expect(mergePublicPublishing(an, {}, 'Wir').siteLinkVisible).toBe(true)
  })

  it('ist ein Owner-Feld', () => {
    const lib = (pub: Record<string, unknown>) => ({ id: 'l', label: 'L', type: 'local', path: '', isEnabled: true, config: { publicPublishing: pub } }) as unknown as Library
    expect(geaenderteOwnerFelder(lib(ALT), lib({ ...ALT, siteLinkVisible: true }))).toEqual(['config.publicPublishing.siteLinkVisible'])
  })

  it('Bruecke nennt Schalter und Wirkung', () => {
    expect(veroeffentlichungSicht({ ...ALT, siteLinkVisible: true })).toMatchObject({ siteLinkVisible: true, siteLinkSicht: { wirkung: 'wirksam' } })
    expect(veroeffentlichungSicht(ALT)).toMatchObject({ siteLinkVisible: false, siteLinkSicht: { wirkung: 'aus' } })
  })
})
