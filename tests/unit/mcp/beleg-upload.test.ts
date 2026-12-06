/**
 * @fileoverview Unit-Tests: Beleg als Datei annehmen (Weg B, 06.12.2026).
 *
 * Kern: die Pruefsumme muss zu den angekommenen Bytes passen, sonst wird
 * nichts geschrieben; aus dem Formular wird die gewohnte Eingabe von
 * `sitzung_abschliessen`, ohne die 100-kB-Grenze des Text-Wegs.
 */

import { createHash } from 'crypto'
import { describe, expect, it } from 'vitest'
import {
  BELEG_TEXT_MAX_BYTES, BELEG_UPLOAD_MAX_BYTES, SitzungsAbschlussError,
} from '@/lib/agent-view/sitzungen-register/abschluss/abschluss-typen'
import { leseAbschlussEingabe } from '@/lib/agent-view/sitzungen-register/abschluss/eingabe-lesen'
import { leseBelegUpload } from '@/lib/mcp/beleg-upload'

const SITZUNG = 'session_01ABCDEFGHIJKLMNOPQRSTUV'
const NAME = '2026-12-06 Code Beleg über Umlaute.md'

function sha(bytes: Uint8Array | string): string {
  return createHash('sha256').update(bytes).digest('hex')
}

function formular(inhalt: Uint8Array | string, felder: Record<string, string | string[]> = {}): FormData {
  const form = new FormData()
  form.append('datei', new File([inhalt], 'beleg.md', { type: 'text/markdown' }))
  const standard: Record<string, string | string[]> = {
    sha256: sha(inhalt), libraryId: 'lib-1', sitzungId: SITZUNG, quelle: 'code_cloud',
    belegName: NAME, vorhabenPfad: 'Bereich/Vorhaben',
  }
  for (const [name, wert] of Object.entries({ ...standard, ...felder })) {
    for (const w of Array.isArray(wert) ? wert : [wert]) form.append(name, w)
  }
  return form
}

async function fehlerCode(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    if (error instanceof SitzungsAbschlussError) return error.code
    throw error
  }
  throw new Error('kein Fehler geworfen')
}

describe('leseBelegUpload', () => {
  it('passende Summe: Text, Name und Ort werden zur Abschluss-Eingabe', async () => {
    const text = '---\ntype: chatverlauf\n---\n\nÄrger mit ß und 😀\n'
    const upload = await leseBelegUpload(formular(text, { nebenvorhaben: ['A/B', 'C/D'], zugbereich: '1-40', erzwingen: 'true' }))
    expect(upload.sha256).toBe(sha(text))
    expect(upload.bytes).toBe(Buffer.byteLength(text, 'utf-8'))
    expect(upload.roh).toMatchObject({
      belegText: text, belegName: NAME, vorhabenPfad: 'Bereich/Vorhaben', quelle: 'code_cloud',
      nebenvorhaben: ['A/B', 'C/D'], zugbereich: { von: 1, bis: 40 }, erzwingen: true,
    })
    expect(upload.roh.ohneVorhaben).toBeUndefined()
  })

  it('abweichende Summe: pruefsumme_abweichend, nichts weiter', async () => {
    expect(await fehlerCode(leseBelegUpload(formular('abc', { sha256: sha('abd') })))).toBe('pruefsumme_abweichend')
  })

  it('Summe in Grossbuchstaben gilt; keine Hex-Summe ist ein Eingabefehler', async () => {
    await expect(leseBelegUpload(formular('abc', { sha256: sha('abc').toUpperCase() }))).resolves.toBeDefined()
    expect(await fehlerCode(leseBelegUpload(formular('abc', { sha256: 'xyz' })))).toBe('eingabe_ungueltig')
  })

  it('kein UTF-8 wird abgewiesen statt verstuemmelt abgelegt', async () => {
    const latin1 = new Uint8Array([0x66, 0xfc, 0x72]) // „für" in Latin-1
    expect(await fehlerCode(leseBelegUpload(formular(latin1)))).toBe('eingabe_ungueltig')
  })

  it('ein BOM bleibt erhalten — die Summe des Abgelegten stimmt mit der gesendeten', async () => {
    const mitBom = new Uint8Array([0xef, 0xbb, 0xbf, 0x61])
    const upload = await leseBelegUpload(formular(mitBom))
    expect(sha(upload.roh.belegText as string)).toBe(sha(mitBom))
  })

  it('fehlende Pflichtfelder und unbekannte Quelle sind benannte Eingabefehler', async () => {
    const ohneDatei = formular('abc')
    ohneDatei.delete('datei')
    expect(await fehlerCode(leseBelegUpload(ohneDatei))).toBe('eingabe_ungueltig')
    const ohneName = formular('abc')
    ohneName.delete('belegName')
    expect(await fehlerCode(leseBelegUpload(ohneName))).toBe('eingabe_ungueltig')
    expect(await fehlerCode(leseBelegUpload(formular('abc', { quelle: 'irgendwo' })))).toBe('eingabe_ungueltig')
    expect(await fehlerCode(leseBelegUpload(formular('abc', { erzwingen: 'ja' })))).toBe('eingabe_ungueltig')
  })

  it('ueber der Upload-Grenze: beleg_zu_gross', async () => {
    const gross = new Uint8Array(BELEG_UPLOAD_MAX_BYTES + 1).fill(0x61)
    expect(await fehlerCode(leseBelegUpload(formular(gross)))).toBe('beleg_zu_gross')
  })
})

describe('Grenze des Text-Wegs', () => {
  it('der Upload hebt die 100-kB-Grenze auf, das Werkzeug behaelt sie', async () => {
    const text = 'a'.repeat(BELEG_TEXT_MAX_BYTES + 10)
    const { roh } = await leseBelegUpload(formular(text))
    expect(() => leseAbschlussEingabe(roh)).toThrow('beleg_zu_gross')
    expect(leseAbschlussEingabe(roh, { textGrenzeBytes: BELEG_UPLOAD_MAX_BYTES }).beleg).toMatchObject({ art: 'text', name: NAME })
  })
})
