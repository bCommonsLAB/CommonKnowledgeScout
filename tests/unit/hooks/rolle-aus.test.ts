/**
 * 14.12.2026: Creator ist, wer laut Server Libraries hat — nicht, wer gerade
 * eine Galerie (Explore-Seite, Library-Domaene) ansieht.
 */
import { describe, expect, it } from 'vitest'
import { rolleAus } from '@/hooks/use-user-role'

const ANGEZEIGT = { nurAngezeigt: true }
const EIGENE = {}

describe('rolleAus', () => {
  it('Besucher einer Galerie ohne eigene Libraries ist Gast', () => {
    expect(rolleAus({ mitgliedschaften: 0, libraries: [ANGEZEIGT], multipleUsers: true })).toBe('guest')
    expect(rolleAus({ mitgliedschaften: null, libraries: [ANGEZEIGT], multipleUsers: true })).toBe('guest')
  })

  it('Owner auf einer Galerie bleibt Creator, auch wenn das Atom nur die angezeigte Library haelt', () => {
    expect(rolleAus({ mitgliedschaften: 3, libraries: [ANGEZEIGT], multipleUsers: true })).toBe('creator')
  })

  it('frisch angelegte Library zaehlt, bevor die Liste des Servers neu geladen ist', () => {
    expect(rolleAus({ mitgliedschaften: 0, libraries: [EIGENE], multipleUsers: true })).toBe('creator')
  })

  it('ohne Libraries Gast, ausser ohne mehrere Nutzer (Desktop)', () => {
    expect(rolleAus({ mitgliedschaften: 0, libraries: [], multipleUsers: true })).toBe('guest')
    expect(rolleAus({ mitgliedschaften: 0, libraries: [], multipleUsers: false })).toBe('creator')
  })
})
