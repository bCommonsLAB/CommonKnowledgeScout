/**
 * Welle H4b, Online-Verhalten unveraendert (Owner 08.12.2026): Auf der
 * Web-Instanz (keine Verbindung, keine Geraete-Bruecke) nimmt kein Auftrag
 * den Geraete-Zweig. Die Start-Route behaelt ihren Weg (Rueckruf des
 * Secretary), das Anlegen prueft nichts Neues, die Medienablage laedt wie
 * bisher, die Auftragsliste fragt nur die eigene Datenbank und nie das Netz,
 * und die Faehigkeiten einer eigenen Library bleiben „alles“.
 *
 * Gegenprobe: Fuer eine verbundene Library auf dem Geraet sperrt die
 * Medienablage laut und die Start-Route nimmt den Geraete-Zweig.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db/postgres', () => ({ getDatenbank: async () => ({ db: 'server-db' }) }))

import { faehigkeitenAmDatenort } from '@/lib/db/datenort'
import { ausfuehrungsOrt } from '@/lib/external-jobs/ausfuehrungs-ort'
import { verlangeMedienablageDieserInstanz } from '@/lib/media/medienablage-der-library'
import { auftraegeDerLibrary, verlangeAnlegenHier } from '@/lib/repositories/auftraege-der-library'
import { datenortWieNachNeustart } from '@/lib/verbindung/datenort-merken'
import { BRUECKE_SCHLUESSEL, type GeraeteBruecke } from '@/lib/verbindung/geraete-bruecke'
import { schreibeVerbindung } from '@/lib/verbindung/verbindung-ablage'

const fetchSpion = vi.fn(async () => new Response('null'))

beforeEach(() => {
  datenortWieNachNeustart()
  vi.stubGlobal('fetch', fetchSpion)
  fetchSpion.mockClear()
})

afterEach(() => {
  datenortWieNachNeustart()
  delete (globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL]
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe.each(['mongodb', 'postgres'] as const)('Web-Instanz (KS_DB_MODE=%s): Online-Verhalten unveraendert', (modus) => {
  beforeEach(() => { vi.stubEnv('KS_DB_MODE', modus) })

  it('die Start-Route behaelt ihren Weg: Ausfuehrung „diese-instanz“', async () => {
    expect(await ausfuehrungsOrt('lib-a')).toEqual({ art: 'diese-instanz' })
  })

  it('Anlegen eines Auftrags (auch PDF mit Transformation und Index) prueft nichts Neues', async () => {
    await expect(verlangeAnlegenHier({ jobId: 'j', job_type: 'pdf', libraryId: 'lib-a', parameters: {} })).resolves.toBeUndefined()
  })

  it('die Medienablage laedt wie bisher', async () => {
    await expect(verlangeMedienablageDieserInstanz('lib-a', 'Bild')).resolves.toBeUndefined()
  })

  it('die Auftraege einer Library kommen nur aus der eigenen Datenbank, ohne Netz', async () => {
    const a = await auftraegeDerLibrary('lib-a')
    expect(typeof a.liste).toBe('function')
    expect(fetchSpion).not.toHaveBeenCalled()
  })

  it('Faehigkeiten der eigenen Library bleiben „alles“', () => {
    expect(faehigkeitenAmDatenort({ art: 'eigene-datenbank' })).toEqual({
      lesen: true, aendern: true, sterneSetzen: true, fragenStellen: true,
      auftraege: true, auftraegeSehen: true, auftraegeSteuern: true, dateien: true,
    })
  })
})

describe('Gegenprobe auf dem Geraet: verbundene Library', () => {
  beforeEach(async () => {
    vi.stubEnv('KS_DB_MODE', 'postgres')
    let inhalt: string | null = null
    const b: GeraeteBruecke = {
      ablageSicher: () => true,
      ablageLesen: async () => inhalt,
      ablageSchreiben: async (s: string) => { inhalt = s },
      ablageLoeschen: async () => { inhalt = null },
      anmeldeFenster: async () => { throw new Error('nicht gebraucht') },
    }
    ;(globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL] = b
    await schreibeVerbindung(b, {
      fassung: 1, adresse: 'https://web.example.org', kennung: 'geraet-1', geraetName: 'Rechner', schluessel: `ksg_${'a'.repeat(64)}`,
      verbundenAm: '2026-12-07T10:00:00.000Z', libraries: [{ id: 'buero', label: 'Büro', rolle: 'owner', auchAufDiesemGeraet: false }],
    })
    datenortWieNachNeustart()
  })

  it('die Start-Route nimmt den Geraete-Zweig', async () => {
    expect(await ausfuehrungsOrt('buero')).toEqual({ art: 'geraet', ort: { adresse: 'https://web.example.org', libraryId: 'buero' } })
    expect(await ausfuehrungsOrt('lib-a')).toEqual({ art: 'diese-instanz' })
  })

  it('die Medienablage dieses Geraets sperrt laut (H4b-2)', async () => {
    await expect(verlangeMedienablageDieserInstanz('buero', '„img.png“ in die Medienablage laden')).rejects.toThrow(/H4b-2.*intern/)
    await expect(verlangeMedienablageDieserInstanz('lib-a', 'Bild')).resolves.toBeUndefined()
  })
})
