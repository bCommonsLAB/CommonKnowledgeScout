/**
 * Geraete-Seite, Welle H3: Die Wahlstelle schickt Schreiben einer verbundenen
 * Library an die Web-Instanz (gebaute Domaenen), wirft fuer nicht gebaute mit
 * dem Namen der naechsten Welle, und `doppelt` bleibt ein Fehler. Faehigkeiten
 * folgen der Rolle an der Web-Instanz. Die Web-Instanz ist ein Fetch-Stummel;
 * die Rechte dort pruefen `tests/unit/geraete/fern-schreiben.test.ts`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db/postgres', () => ({ getDatenbank: async () => ({ db: 'pglite-db' }) }))

import { LOCAL_OWNER_EMAIL } from '@/lib/auth/local-owner'
import { faehigkeitenFuerLibrary, waehleUmsetzung } from '@/lib/db/umsetzung'
import { fernText } from '@/lib/geraete/fern-daten'
import { speichereVerbrauchAufruf } from '@/lib/repositories/erschliessung-verbrauch-repo'
import { shadowTwinSpeicher } from '@/lib/repositories/shadow-twin-repo'
import { setState } from '@/lib/repositories/source-user-states-repo'
import { templateSpeicher } from '@/lib/repositories/template-repo'
import { upsertVectors, type VectorDocument } from '@/lib/repositories/vector-repo'
import type { Library } from '@/types/library'
import { datenortWieNachNeustart } from '@/lib/verbindung/datenort-merken'
import { BRUECKE_SCHLUESSEL, type GeraeteBruecke } from '@/lib/verbindung/geraete-bruecke'
import { schreibeVerbindung, type GemerkteLibrary } from '@/lib/verbindung/verbindung-ablage'

const WEB = 'https://web.example.org'
const aufrufe: Array<{ aufruf: string; argumente: Record<string, unknown> }> = []
let antwort: () => Response

function json(status: number, inhalt: unknown): Response {
  return new Response(fernText(inhalt), { status, headers: { 'Content-Type': 'application/json' } })
}

async function verbundenMit(libraries: GemerkteLibrary[]): Promise<void> {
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
    fassung: 1, adresse: WEB, kennung: 'geraet-1', geraetName: 'Rechner', schluessel: `ksg_${'a'.repeat(64)}`,
    verbundenAm: '2026-12-07T10:00:00.000Z', libraries,
  })
  datenortWieNachNeustart()
}

const KO: GemerkteLibrary = { id: 'fern-ko', label: 'Gemeinsam', rolle: 'co-creator', auchAufDiesemGeraet: false }
const LESEN: GemerkteLibrary = { id: 'fern-lesen', label: 'Nur lesen', rolle: 'reader', auchAufDiesemGeraet: false }

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'postgres')
  aufrufe.length = 0
  antwort = () => json(200, { ok: true })
  vi.stubGlobal('fetch', vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    aufrufe.push(JSON.parse(String(init?.body)) as { aufruf: string; argumente: Record<string, unknown> })
    return antwort()
  }))
  await verbundenMit([KO, LESEN])
})

afterEach(() => {
  datenortWieNachNeustart()
  delete (globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL]
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('Faehigkeiten folgen der Rolle an der Web-Instanz', () => {
  it('Co-Creator: Sterne setzen, Auftraege ansehen und steuern; Fragen, Aendern, Dateien, neue Auftraege gesperrt', async () => {
    expect(await faehigkeitenFuerLibrary('fern-ko', 'co-creator')).toMatchObject({
      lesen: true, sterneSetzen: true, fragenStellen: false, aendern: false, dateien: false, auftraege: false,
      auftraegeSehen: true, auftraegeSteuern: true,
    })
  })
  it('Leserin: keine Sterne, Auftraege nur ansehen', async () => {
    expect(await faehigkeitenFuerLibrary('fern-lesen', 'reader')).toMatchObject({
      sterneSetzen: false, fragenStellen: false, auftraegeSehen: true, auftraegeSteuern: false,
    })
  })
})

describe('Gebaute Domaenen schreiben ueber die Web-Instanz', () => {
  it('Stern setzen: ohne Person und ohne Anzeigenamen vom Geraet', async () => {
    await setState('fern-ko', 'f1', LOCAL_OWNER_EMAIL, 'favorite', { userDisplayName: 'Name auf dem Gerät' })
    expect(aufrufe).toEqual([{ aufruf: 'sterne.setzen', argumente: { fileId: 'f1', state: 'favorite', libraryId: 'fern-ko' } }])
  })

  it('Stern entfernen bei fehlendem Recht: Klartext der Web-Instanz, kein Ausweichen', async () => {
    antwort = () => json(403, { fehler: 'kein-zugriff', meldung: 'Mitgestalten ist Besitzerin und Co-Creators vorbehalten.' })
    await expect(setState('fern-lesen', 'f1', LOCAL_OWNER_EMAIL, null)).rejects.toThrow(/Co-Creators vorbehalten/)
  })

  it('Twin-Artefakt: Person geht nicht mit, Kennung der Library schon', async () => {
    const s = await shadowTwinSpeicher('fern-ko')
    await s.schreibeArtefakt({
      libraryId: 'fern-ko', sourceId: 'q1', kopf: { userEmail: LOCAL_OWNER_EMAIL, sourceName: 'a.pdf', parentId: 'root' },
      key: { sourceId: 'q1', kind: 'transcript', targetLanguage: 'de' },
      record: { markdown: '# A', createdAt: '2026-12-07T10:00:00.000Z', updatedAt: '2026-12-07T10:00:00.000Z' },
      jetzt: '2026-12-07T10:00:00.000Z',
    })
    expect(aufrufe[0]).toMatchObject({ aufruf: 'twins.schreibeArtefakt', argumente: { libraryId: 'fern-ko', kopf: { sourceName: 'a.pdf', parentId: 'root' } } })
    expect(JSON.stringify(aufrufe)).not.toContain(LOCAL_OWNER_EMAIL)
  })

  it('Vektoren: in Teilen zu hoechstens 100, ohne libraryId und user', async () => {
    const vektoren = Array.from({ length: 250 }, (_, i) => ({
      _id: `d-${i}`, kind: 'chunk', libraryId: 'fern-ko', user: LOCAL_OWNER_EMAIL, fileId: 'd', embedding: [0, 1, 0], upsertedAt: 'x',
    })) as VectorDocument[]
    await upsertVectors({ libraryId: 'fern-ko', sammlung: null }, vektoren, 3, { id: 'fern-ko' } as Library)
    expect(aufrufe.map((a) => (a.argumente.vectors as unknown[]).length)).toEqual([100, 100, 50])
    expect(JSON.stringify(aufrufe)).not.toContain(LOCAL_OWNER_EMAIL)
    expect(JSON.stringify(aufrufe)).not.toContain('"user"')
  })

  it('Verbrauch anhaengen: Ergebnis der Web-Instanz kommt zurueck', async () => {
    antwort = () => json(200, { ok: true, ergebnis: 'schon_vorhanden' })
    const aufruf = { prozessId: 'p1', zeit: '2026-12-07T10:00:00.000Z', angabe: false, kostenStatus: null, kostenUsd: null, tokens: null, ausSpeicher: null, zeilen: [] }
    expect(await speichereVerbrauchAufruf({ libraryId: 'fern-ko', jobId: 'j1', schritt: 'extraktion', sourceItemId: null }, aufruf)).toBe('schon_vorhanden')
    expect(aufrufe[0]).toMatchObject({ aufruf: 'verbrauch.haengeAufrufAn', argumente: { jobId: 'j1', libraryId: 'fern-ko' } })
  })
})

describe('Nicht gebaut oder nicht eindeutig: laut', () => {
  it('Vorlage einer fremden Library wirft und schickt nichts (H3b)', async () => {
    await expect((await templateSpeicher('fern-ko')).legeAn({ libraryId: 'andere' } as never)).rejects.toThrow(/über den Ort von fern-ko/)
    expect(aufrufe).toHaveLength(0)
  })

  it('Domaene ohne dritte Umsetzung sagt, dass es keinen Weg gibt', async () => {
    const wahl = waehleUmsetzung({ mongodb: () => 'mongo', postgres: () => 'sql' }, { libraryId: 'fern-ko' })
    await expect(wahl).rejects.toThrow(/keinen Weg über die Web-Instanz/)
  })

  it('doppelt bleibt ein Fehler, auch beim Schreiben', async () => {
    await verbundenMit([{ ...KO, auchAufDiesemGeraet: true }])
    await expect(setState('fern-ko', 'f1', LOCAL_OWNER_EMAIL, 'favorite')).rejects.toThrow(/auf diesem Gerät und an der Web-Instanz/)
    expect(aufrufe).toHaveLength(0)
  })
})
