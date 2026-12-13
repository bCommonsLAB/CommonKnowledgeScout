/**
 * @fileoverview Spiegel-Datei des Transkripts fuer `transformation_vorbereiten`.
 *
 * @description
 * Ein Agent, der eine Transformation selbst rechnet, soll den Wortlaut aus
 * der Transkript-Datei im Library-Ordner lesen (`_<Quelldatei>/<Basisname>.md`),
 * nicht aus dem Original und nicht Seite fuer Seite ueber die Bruecke. Diese
 * Funktion sagt ihm, WO die Datei liegt und ob sie den Stand der Datenbank
 * traegt — gegen den prueft `transformation_vorlegen`. Fehlt die Datei oder
 * weicht sie ab, steht das hier in Klartext; der Agent fragt dann den
 * Anwender, statt still auf einen anderen Weg auszuweichen.
 *
 * Liest nur: eine Aufloesung im Speicher und eine Datei.
 *
 * @module mcp
 */

import { resolveArtifact } from '@/lib/shadow-twin/artifact-resolver'
import { hasMirrorDrift } from '@/lib/shadow-twin/curation-plan'
import { twinBestandExportOffen } from '@/lib/shadow-twin/shadow-twin-config'
import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'
import { normalisiere } from './storage/adressierung'
import type { ResolvedSource } from './tools-erschliessen-shared'

export interface TranskriptDatei {
  vorhanden: boolean
  /** Library-relativer Pfad der Datei; null: keine im Speicher. */
  pfad: string | null
  /** `gleich`: Wortlaut wie in der Datenbank. `weicht_ab`: nicht lokal lesen. */
  stand: 'gleich' | 'weicht_ab' | null
  hinweis: string | null
}

const OHNE_DATEI_FRAGE =
  'Den Anwender fragen, wie weiter: Datei erzeugen lassen, den Wortlaut über seiten: { von, bis } holen, ' +
  'das Original lesen (anderer Wortlaut, mehr Aufwand) oder transformation_starten.'

export async function findeTranskriptDatei(args: {
  library: Library
  provider: StorageProvider
  source: ResolvedSource
  transkript: string
}): Promise<TranskriptDatei> {
  const { library, provider, source, transkript } = args
  const gefunden = await resolveArtifact(provider, {
    sourceItemId: source.itemId, sourceName: source.name, parentId: source.parentId,
    targetLanguage: '', preferredKind: 'transcript',
  })
  if (!gefunden) {
    const grund = twinBestandExportOffen(library)
      ? 'Der Twin-Bestand dieser Library ist noch nicht ins Verzeichnis geschrieben; das Transkript liegt nur in der Datenbank.'
      : `Im Speicher liegt keine Transkript-Datei zu "${source.name}"; das Transkript liegt nur in der Datenbank.`
    return {
      vorhanden: false, pfad: null, stand: null,
      hinweis: `${grund} twins_synchronisieren (preset export) für den Ordner schreibt sie. ${OHNE_DATEI_FRAGE}`,
    }
  }
  const pfad = normalisiere(await provider.getPathById(gefunden.fileId))
  const text = await (await provider.getBinary(gefunden.fileId)).blob.text()
  if (hasMirrorDrift({ mongoMarkdown: transkript, mirrorMarkdown: text })) {
    return {
      vorhanden: true, pfad, stand: 'weicht_ab',
      hinweis:
        'Die Datei weicht vom Transkript in der Datenbank ab (Handkorrektur oder alter Export). Geprüft wird gegen die Datenbank — ' +
        `diese Datei NICHT als Wortlaut nehmen. twins_synchronisieren für den Ordner (import übernimmt die Datei, export überschreibt sie). ${OHNE_DATEI_FRAGE}`,
    }
  }
  return { vorhanden: true, pfad, stand: 'gleich', hinweis: null }
}
