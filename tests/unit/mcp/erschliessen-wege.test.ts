/**
 * Audio-Optionen der Bruecke: Eingabe → Job-Optionen, naechster Schritt
 * (Korrektur-Reiter), Audio-Kontext eines Jobs ohne Sprecher-Schalter.
 */
import { describe, it, expect } from 'vitest'
import { AUDIO_NAECHSTER_SCHRITT, AUDIO_TRANSKRIPTION_HINWEIS, audioOptionenAusEingabe } from '@/lib/mcp/erschliessen-wege'
import { audioKontextVonJob } from '@/lib/mcp/job-audio-kontext'

describe('audioOptionenAusEingabe', () => {
  it('bildet die Bruecken-Eingabe auf die Job-Optionen der Pipeline-Route ab', () => {
    expect(audioOptionenAusEingabe({ kontext: ' Vortrag Klima ', begriffe: ['Aichner', ' ', 'SHF'] }))
      .toEqual({ audioPrompt: 'Vortrag Klima', audioKeywords: ['Aichner', 'SHF'] })
    expect(audioOptionenAusEingabe({})).toEqual({})
  })
})

describe('naechster Schritt nach der Transkription', () => {
  it('nennt den Reiter „Korrektur" fuer Pruefung und Sprecher, sonst nichts', () => {
    expect(AUDIO_NAECHSTER_SCHRITT).toMatch(/im Reiter „Korrektur"/)
    expect(AUDIO_NAECHSTER_SCHRITT).toMatch(/Sprecher zuordnen/)
    expect(AUDIO_TRANSKRIPTION_HINWEIS).toEqual({ naechsterSchritt: AUDIO_NAECHSTER_SCHRITT })
  })
})

describe('audioKontextVonJob', () => {
  it('liest Kontext und Begriffe vom Job; eine alte Option speakerMode erscheint nicht', () => {
    expect(audioKontextVonJob({ correlation: { options: { speakerMode: true, audioPrompt: 'Thema', audioKeywords: ['A', 1] } } }))
      .toEqual({ kontext: 'Thema', begriffe: ['A'] })
    expect(audioKontextVonJob({ correlation: { options: {} } })).toEqual({ kontext: null, begriffe: [] })
  })
})
