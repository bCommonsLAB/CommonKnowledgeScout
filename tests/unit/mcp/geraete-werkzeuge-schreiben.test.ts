/**
 * Welle H6b: Die SCHREIBENDEN Speicher-Werkzeuge auf GERAETE_WERKZEUGE tragen
 * auf dem Geraet: Sie schreiben in den Ordner dieses Rechners (nach
 * bestandener Kennungspruefung), und das Aktions-Protokoll schreibt das
 * Geraet NICHT (das tut die Web-Instanz, `geraete-weiche.ts`). Aufbau wie in
 * `geraete-werkzeuge-auf-dem-geraet.test.ts`.
 */
import { readFile, stat } from 'fs/promises'
import * as path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const protokoll = vi.hoisted(() => [] as unknown[])
vi.mock('@/lib/repositories/aktions-protokoll-repo', () => ({
  MAX_BEGRUENDUNG: 500,
  protokolliereAktion: async (eintrag: unknown) => { protokoll.push(eintrag) },
}))
vi.mock('@/lib/services/library-service', () => ({
  LibraryService: {
    getInstance: () => ({
      isOwner: async () => false,
      getUserLibraries: async () => [],
      getLibraryById: async (id: string) => (id === 'buero' ? (await import('./geraet-aufbau')).STECKBRIEF : null),
      getLibrary: async (_email: string, id: string) => (id === 'buero' ? (await import('./geraet-aufbau')).STECKBRIEF : null),
    }),
  },
}))

import { WERKZEUG_RECHTE } from '@/lib/mcp/werkzeug-rechte'
import { GEPRUEFT, ausfuehren, ordnerAbbauen, ordnerAufbauen, text } from './geraet-aufbau'

let ordner: string
const B = { begruendung: 'Prüffall H6b auf dem Gerät' }

beforeEach(async () => {
  vi.stubEnv('KS_DB_MODE', 'postgres')
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('kein Netz im Test') }))
  protokoll.length = 0
  ordner = await ordnerAufbauen()
})

afterEach(async () => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  await ordnerAbbauen(ordner)
})

const lies = (rel: string) => readFile(path.join(ordner, rel), 'utf8')
const gibt = async (rel: string) => stat(path.join(ordner, rel)).then(() => true, () => false)

/** Je Werkzeug: Argumente und was danach im Ordner stimmen muss. */
/** Version einer Datei, wie `stat` sie nennt (Pflicht `ifVersion` beim Ueberschreiben). */
async function version(pfad: string): Promise<string> {
  const v = (JSON.parse(text(await ausfuehren('stat', { pfad }))) as { version?: unknown }).version
  if (typeof v !== 'string') throw new Error(`stat nennt keine Version fuer ${pfad}`)
  return v
}

type Argumente = Record<string, unknown> | (() => Promise<Record<string, unknown>>)

const FAELLE: Record<string, { argumente: Argumente; danach: () => Promise<void> }> = {
  datei_anlegen: {
    argumente: { pfad: 'Neu/neu.md', inhalt: '# Neu\n', elternAnlegen: true, ...B },
    danach: async () => expect(await lies('Neu/neu.md')).toBe('# Neu\n'),
  },
  datei_schreiben: {
    argumente: async () => ({ pfad: 'Vortraege/notiz.md', inhalt: '# Ersetzt\n', ifVersion: await version('Vortraege/notiz.md'), ...B }),
    danach: async () => expect(await lies('Vortraege/notiz.md')).toBe('# Ersetzt\n'),
  },
  datei_patchen: {
    argumente: async () => ({
      pfad: 'Vortraege/notiz.md', modus: { art: 'ersetze', altText: 'Inhalt der Notiz.', neuText: 'Geändert auf dem Gerät.' },
      ifVersion: await version('Vortraege/notiz.md'), ...B,
    }),
    danach: async () => expect(await lies('Vortraege/notiz.md')).toContain('Geändert auf dem Gerät.'),
  },
  datei_binaer_anlegen: {
    argumente: { pfad: 'Vortraege/klein.bin', inhaltBase64: Buffer.from('hallo').toString('base64'), ...B },
    danach: async () => expect(await lies('Vortraege/klein.bin')).toBe('hallo'),
  },
  ordner_anlegen: {
    argumente: { pfad: 'Archiv/2026', elternAnlegen: true, ...B },
    danach: async () => expect(await gibt('Archiv/2026')).toBe(true),
  },
  verschieben: {
    argumente: { von: 'Vortraege/notiz.md', nach: 'Vortraege/umbenannt.md', ...B },
    danach: async () => {
      expect(await gibt('Vortraege/notiz.md')).toBe(false)
      expect(await lies('Vortraege/umbenannt.md')).toContain('Inhalt der Notiz.')
    },
  },
  kopieren: {
    argumente: { von: 'Vortraege', nach: 'Kopie', ...B },
    danach: async () => expect(await lies('Kopie/notiz.md')).toContain('Inhalt der Notiz.'),
  },
}

describe('schreibende Speicher-Werkzeuge tragen auf dem Geraet', () => {
  it('jedes schreibende Werkzeug der Liste hat einen Fall und verlangt Mitgestalten', () => {
    expect(Object.keys(FAELLE).sort()).toEqual([...GEPRUEFT.schreiben].sort())
    for (const name of GEPRUEFT.schreiben) expect(WERKZEUG_RECHTE.get(name)?.stufe).toBe('mitgestalten')
  })

  for (const [werkzeug, fall] of Object.entries(FAELLE)) {
    it(`${werkzeug} schreibt in den Ordner dieses Rechners, ohne eigenes Protokoll`, async () => {
      const ergebnis = await ausfuehren(werkzeug, typeof fall.argumente === 'function' ? await fall.argumente() : fall.argumente)
      expect(ergebnis.isError ?? false, text(ergebnis)).toBe(false)
      await fall.danach()
      expect(protokoll).toEqual([])
    })
  }

  it('verschieben in einen anderen Ordner mit neuem Namen (Kennung aendert sich unterwegs)', async () => {
    await ausfuehren('ordner_anlegen', { pfad: 'Ziel', ...B })
    const ergebnis = await ausfuehren('verschieben', { von: 'Vortraege/notiz.md', nach: 'Ziel/neu.md', ...B })
    expect(ergebnis.isError ?? false, text(ergebnis)).toBe(false)
    expect(await lies('Ziel/neu.md')).toContain('Inhalt der Notiz.')
    expect(JSON.parse(text(ergebnis))).toMatchObject({ nach: 'Ziel/neu.md', idGeaendert: expect.any(Object) })
  })
})
