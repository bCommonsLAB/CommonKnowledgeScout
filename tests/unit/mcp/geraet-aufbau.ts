/**
 * Gemeinsamer Aufbau der Geraete-Tests (Welle H6): eine verbundene
 * Buero-Library mit echtem Ordner und bestandener Kennungspruefung in der
 * Verbindungsdatei, wie `helfer-ordner.test.ts`. Ausgefuehrt wird ueber
 * `fuehreAuftragAus`, also wie im Abholer (In-Memory-MCP, lokaler Besitzer).
 */
import { mkdtemp, mkdir, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import * as path from 'path'
import { fuehreAuftragAus, werkzeugClientVergessen } from '@/lib/verbindung/bruecken-ausfuehrung'
import { datenortWieNachNeustart } from '@/lib/verbindung/datenort-merken'
import { BRUECKE_SCHLUESSEL, type GeraeteBruecke } from '@/lib/verbindung/geraete-bruecke'
import { schreibeVerbindung, type GemerkteLibrary } from '@/lib/verbindung/verbindung-ablage'

export const STECKBRIEF = { id: 'buero', label: 'Büro', type: 'helfer', path: '', isEnabled: true, config: {} }
export const WEB = 'https://web.example.org'

export function gemerkt(pruefung: 'gleich' | 'abweichend', pfad: string): GemerkteLibrary {
  return {
    id: 'buero', label: 'Büro', rolle: 'co-creator', auchAufDiesemGeraet: false, steckbrief: STECKBRIEF,
    dateien: {
      pfad, gewaehltAm: '2026-12-11T09:00:00.000Z',
      pruefung: {
        pfad, am: '2026-12-11T09:01:00.000Z', ergebnis: pruefung, meldung: pruefung,
        zahlen: { stichprobe: 1, gleich: pruefung === 'gleich' ? 1 : 0, abweichend: pruefung === 'gleich' ? 0 : 1, fehlend: 0, ohnePfad: 0 },
      },
    },
  }
}

export async function verbinden(libraries: GemerkteLibrary[]): Promise<void> {
  let inhalt: string | null = null
  const bruecke: GeraeteBruecke = {
    ablageSicher: () => true,
    ablageLesen: async () => inhalt,
    ablageSchreiben: async (s: string) => { inhalt = s },
    ablageLoeschen: async () => { inhalt = null },
    anmeldeFenster: async () => { throw new Error('nicht gebraucht') },
  }
  ;(globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL] = bruecke
  await schreibeVerbindung(bruecke, {
    fassung: 1, adresse: WEB, kennung: 'geraet-1', geraetName: 'Rechner',
    schluessel: `ksg_${'a'.repeat(64)}`, verbundenAm: '2026-12-08T10:00:00.000Z', libraries,
  })
  datenortWieNachNeustart()
}

/** Legt den Ordner mit zwei Dateien an und verbindet; gibt den Pfad zurueck. */
export async function ordnerAufbauen(): Promise<string> {
  const ordner = await mkdtemp(path.join(tmpdir(), 'geraet-werkzeuge-'))
  await mkdir(path.join(ordner, 'Vortraege'))
  await writeFile(path.join(ordner, 'Vortraege', 'notiz.md'), '# Titel\n\nInhalt der Notiz.\n')
  await writeFile(path.join(ordner, 'Vortraege', 'bild.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  await verbinden([gemerkt('gleich', ordner)])
  werkzeugClientVergessen()
  return ordner
}

export async function ordnerAbbauen(ordner: string): Promise<void> {
  datenortWieNachNeustart()
  delete (globalThis as Record<string, unknown>)[BRUECKE_SCHLUESSEL]
  await rm(ordner, { recursive: true, force: true })
}

export function text(ergebnis: { content: Array<{ text?: string }> }): string {
  return ergebnis.content[0]?.text ?? ''
}

export async function ausfuehren(werkzeug: string, argumente: Record<string, unknown>) {
  return fuehreAuftragAus({ auftragId: 'a1', libraryId: 'buero', werkzeug, argumente: { libraryId: 'buero', ...argumente } })
}

/** Werkzeuge, deren Tragen auf dem Geraet je eine Testdatei belegt (Liste muss gleich GERAETE_WERKZEUGE sein). */
export const GEPRUEFT = {
  lesen: ['ordner_listen', 'pfad_aufloesen', 'stat', 'datei_lesen', 'datei_binaer_lesen', 'speicher_info'],
  schreiben: ['datei_anlegen', 'datei_schreiben', 'datei_patchen', 'datei_binaer_anlegen', 'ordner_anlegen', 'verschieben', 'kopieren'],
  auftraege: ['quelle_erschliessen', 'job_status', 'job_liste', 'job_abbrechen', 'transformation_starten'],
  twinsUndIndex: ['artefakt_lesen', 'twins_pruefen', 'index_aktualisieren'],
} as const
