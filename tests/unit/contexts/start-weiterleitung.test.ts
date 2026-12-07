/**
 * Befund 07.12.2026 (Desktop-App, erster Start ohne Library): Auf `/start`
 * leitete der Speicher-Kontext nach `/start` weiter und lud die Seite alle
 * 500 ms neu. Diese Regeln verhindern das.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sollZumStartWeiterleiten } from '@/contexts/start-weiterleitung'

describe('sollZumStartWeiterleiten', () => {
  it('leitet auf /start nicht noch einmal nach /start (sonst Neuladen ohne Ende)', () => {
    expect(sollZumStartWeiterleiten('/start')).toBe(false)
    expect(sollZumStartWeiterleiten('/start/')).toBe(false)
  })

  it('laesst Personen in den Einstellungen', () => {
    expect(sollZumStartWeiterleiten('/settings')).toBe(false)
    expect(sollZumStartWeiterleiten('/settings/verbindung')).toBe(false)
  })

  it('leitet von anderen Seiten weiter', () => {
    expect(sollZumStartWeiterleiten('/')).toBe(true)
    expect(sollZumStartWeiterleiten('/library')).toBe(true)
    expect(sollZumStartWeiterleiten('/startseite')).toBe(true)
    expect(sollZumStartWeiterleiten('/settingsx')).toBe(true)
  })

  it('der Speicher-Kontext fragt diese Regel, bevor er nach /start leitet', () => {
    const quelle = readFileSync('src/contexts/storage-context.tsx', 'utf8')
    const weiterleitung = quelle.indexOf("window.location.href = '/start'")
    const pruefung = quelle.lastIndexOf('sollZumStartWeiterleiten(', weiterleitung)
    expect(weiterleitung).toBeGreaterThan(0)
    expect(pruefung).toBeGreaterThan(0)
    expect(weiterleitung - pruefung).toBeLessThan(800)
  })
})
