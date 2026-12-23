import { describe, expect, it } from 'vitest'
import {
  ZUGANG_SEKUNDEN, erzeugePasswortHash, erzeugeZugang, passwortVerletzung, pruefePasswort, pruefeZugang,
} from '@/lib/besucher-passwort/passwort-hash'
import { MAX_JE_ABSENDER, MAX_JE_LIBRARY, merkeFehlversuch, versucheZuruecksetzen, wartezeit } from '@/lib/besucher-passwort/versuche'

describe('Besucher-Passwort: Pruefwert', () => {
  it('enthaelt das Passwort nicht, ist je Aufruf anders und prueft richtig', async () => {
    const a = await erzeugePasswortHash('sommerwiese')
    const b = await erzeugePasswortHash('sommerwiese')
    expect(a).not.toContain('sommerwiese')
    expect(a).not.toBe(b)
    expect(await pruefePasswort('sommerwiese', a)).toBe(true)
    expect(await pruefePasswort('Sommerwiese', a)).toBe(false)
  })
  it('gleiche Umlaute in anderer Unicode-Form gelten', async () => {
    expect(await pruefePasswort('Ho\u0308henweg', await erzeugePasswortHash('H\u00f6henweg'))).toBe(true)
  })
  it('wirft bei unbekanntem Format', async () => {
    await expect(pruefePasswort('egal', 'klartext')).rejects.toThrow('unbekanntem Format')
  })
  it('Laengenregel', () => {
    expect(passwortVerletzung('kurz')).toContain('mindestens 8')
    expect(passwortVerletzung('        ')).toContain('mindestens 8')
    expect(passwortVerletzung(12345678)).toContain('Text')
    expect(passwortVerletzung('langgenug')).toBeNull()
  })
})

describe('Besucher-Passwort: Zugang', () => {
  const jetzt = 1_800_000_000_000
  it('gilt fuer genau diese Library, diesen Pruefwert und 30 Tage', () => {
    const z = erzeugeZugang('lib', 'hash-1', jetzt)
    expect(pruefeZugang(z, 'lib', 'hash-1', jetzt)).toBe(true)
    expect(pruefeZugang(z, 'andere', 'hash-1', jetzt)).toBe(false)
    expect(pruefeZugang(z, 'lib', 'hash-2', jetzt)).toBe(false)
    expect(pruefeZugang(z, 'lib', 'hash-1', jetzt + ZUGANG_SEKUNDEN * 1000)).toBe(false)
  })
  it('laesst sich nicht verlaengern und vertraegt Unsinn', () => {
    const [ablauf, sig] = erzeugeZugang('lib', 'h', jetzt).split('.')
    expect(pruefeZugang(`${Number(ablauf) + 1}.${sig}`, 'lib', 'h', jetzt)).toBe(false)
    for (const wert of [undefined, '', '.', 'abc', `${ablauf}.`, `${ablauf}.x`]) expect(pruefeZugang(wert, 'lib', 'h', jetzt)).toBe(false)
  })
})

describe('Besucher-Passwort: Bremse', () => {
  it('sperrt je Absender, gibt nach dem Fenster frei und deckelt je Library', () => {
    versucheZuruecksetzen()
    for (let i = 0; i < MAX_JE_ABSENDER; i++) merkeFehlversuch('lib', 'a', 1000)
    expect(wartezeit('lib', 'a', 1000)).toBe(600)
    expect(wartezeit('lib', 'b', 1000)).toBe(0)
    expect(wartezeit('lib', 'a', 1000 + 10 * 60 * 1000)).toBe(0)
    for (let i = 0; i < MAX_JE_LIBRARY; i++) merkeFehlversuch('lib2', `ip${i}`, 1000)
    expect(wartezeit('lib2', 'neu', 1000)).toBeGreaterThan(0)
    versucheZuruecksetzen()
  })
})
