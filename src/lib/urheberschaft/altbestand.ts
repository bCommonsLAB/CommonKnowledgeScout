/**
 * @fileoverview Altbestand ohne `erstellt_von` dem Besitzer zuordnen
 * (ADR 0011 Punkt 5, Welle Z1, Teil D). Aufruf: `scripts/urheber-altbestand.ts`.
 *
 * Zuordnen heisst nicht „hat es gemacht“: Neben `erstellt_von` steht
 * `urheber_nachgetragen: true`, und die Anzeige sagt weiter „nicht bekannt“.
 *
 * Twins: Drift-Guard, dann Feld-Patch in Datenbank UND Twin-Datei — derselbe
 * Weg wie `library/veroeffentlichung-bestand.ts`. Liegt die Twin-Datei nicht im
 * Twin-Ordner, wird nichts geschrieben; sonst liefe die Datenbank der Datei
 * voraus (ADR 0015). Index-Eintraege uebernehmen, was am Twin steht.
 * Rohdateien ohne Twin bekommen kein Feld (ADR 0011 Punkt 5).
 *
 * @module urheberschaft
 */

import 'server-only'
import { parseFrontmatter } from '@/lib/markdown/frontmatter'
import { f } from '@/lib/repositories/index-filter'
import { waehleIndex, type IndexOrt } from '@/lib/repositories/index-ort'
import { setzeMetaDokument } from '@/lib/repositories/index-meta-schreiben'
import { getAllShadowTwins, readTranscriptRecord, type ShadowTwinArtifactRecord, type ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import { checkMirrorAndResolveTarget } from '@/lib/shadow-twin/curation-patch'
import { ShadowTwinService } from '@/lib/shadow-twin/store/shadow-twin-service'
import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'
import { ERSTELLT_VON, URHEBER_NACHGETRAGEN, leseUrheberFelder, urheberFelderFuerIndex } from './felder'

type Artefakt = { kind: 'transcript' | 'transformation'; targetLanguage: string; templateName?: string }

export interface AltbestandZeile {
  art: 'twin' | 'index'
  sourceId: string
  name: string
  stand: 'offen' | 'geschrieben' | 'uebersprungen' | 'fehler'
  grund?: string
}

export interface AltbestandLauf {
  /** Twins und Index-Eintraege, die schon eine Person tragen. */
  schonDa: number
  zeilen: AltbestandZeile[]
}

const fehlertext = (error: unknown): string => (error instanceof Error ? error.message : String(error))

function twinsVon(doc: ShadowTwinDocument): Array<{ artefakt: Artefakt; record: ShadowTwinArtifactRecord }> {
  const transkript = readTranscriptRecord(doc)
  const liste: Array<{ artefakt: Artefakt; record: ShadowTwinArtifactRecord }> = transkript
    ? [{ artefakt: { kind: 'transcript', targetLanguage: '' }, record: transkript }] : []
  for (const [templateName, sprachen] of Object.entries(doc.artifacts?.transformation ?? {})) {
    for (const [targetLanguage, record] of Object.entries(sprachen)) {
      if (typeof record?.markdown === 'string') liste.push({ artefakt: { kind: 'transformation', targetLanguage, templateName }, record })
    }
  }
  return liste
}

/** Ein Lauf ueber eine Library. `schreiben: false` liest nur. Wiederholbar: Was eine Person traegt, bleibt. */
export async function trageAltbestandNach(auftrag: {
  library: Library
  ort: IndexOrt | null
  owner: string
  provider: StorageProvider
  schreiben: boolean
}): Promise<AltbestandLauf> {
  const { library, owner, provider, schreiben } = auftrag
  const lauf: AltbestandLauf = { schonDa: 0, zeilen: [] }
  const patches = { [ERSTELLT_VON]: owner, [URHEBER_NACHGETRAGEN]: true }
  /** Werte fuer den Index: der juengste Twin mit echter Person, sonst der Besitzer. */
  const ausTwins = new Map<string, Record<string, unknown>>()

  for (const doc of await getAllShadowTwins(library.id)) {
    const twins = twinsVon(doc)
    const mitPerson = twins
      .filter(({ record }) => leseUrheberFelder(parseFrontmatter(record.markdown).meta)[ERSTELLT_VON])
      .sort((a, b) => b.record.updatedAt.localeCompare(a.record.updatedAt))
    if (mitPerson[0]) ausTwins.set(doc.sourceId, parseFrontmatter(mitPerson[0].record.markdown).meta)
    lauf.schonDa += mitPerson.length
    for (const { artefakt, record } of twins.filter((t) => !mitPerson.includes(t))) {
      const zeile = { art: 'twin' as const, sourceId: doc.sourceId, name: `${doc.sourceName} (${artefakt.templateName ?? 'Transkript'})` }
      try {
        // Wirft bei Abweichung zwischen Datei und Datenbank; dann bleibt beides, wie es ist.
        const ziel = await checkMirrorAndResolveTarget({ provider, doc, artifact: artefakt, mongoMarkdown: record.markdown })
        if (ziel.mirror !== 'twin_folder' || !ziel.mirrorFile) {
          lauf.zeilen.push({ ...zeile, stand: 'uebersprungen', grund: 'Twin-Datei liegt nicht im Twin-Ordner — erst Twins exportieren' })
          continue
        }
        if (schreiben) {
          const service = new ShadowTwinService({
            library, userEmail: owner, sourceId: doc.sourceId, sourceName: doc.sourceName, parentId: doc.parentId, provider,
          })
          await service.patchArtifactFrontmatter({
            ...artefakt, patches, shadowTwinFolderId: ziel.shadowTwinFolderId, knownMirrorFile: ziel.mirrorFile,
          })
        }
        lauf.zeilen.push({ ...zeile, stand: schreiben ? 'geschrieben' : 'offen' })
      } catch (error) {
        // Ein Stueck darf den Lauf nicht abbrechen; der Grund steht in der Zeile.
        lauf.zeilen.push({ ...zeile, stand: 'fehler', grund: fehlertext(error) })
      }
    }
  }

  if (auftrag.ort) await indexNachtragen(auftrag.ort, { lauf, schreiben, patches, ausTwins })
  return lauf
}

async function indexNachtragen(ort: IndexOrt, args: {
  lauf: AltbestandLauf; schreiben: boolean; patches: Record<string, unknown>; ausTwins: ReadonlyMap<string, Record<string, unknown>>
}): Promise<void> {
  const projection = { fileId: 1, fileName: 1, [ERSTELLT_VON]: 1 }
  const eintraege = await waehleIndex<Array<Record<string, unknown>>>(ort, {
    mongodb: (col) => col.find({ kind: 'meta', libraryId: ort.libraryId }, { projection }).toArray(),
    postgres: (ix) => ix.finde([f.gleich('kind', 'meta')], { projektion: projection }),
  })
  for (const eintrag of eintraege) {
    if (leseUrheberFelder(eintrag)[ERSTELLT_VON]) { args.lauf.schonDa += 1; continue }
    const sourceId = String(eintrag.fileId)
    const zeile = { art: 'index' as const, sourceId, name: typeof eintrag.fileName === 'string' ? eintrag.fileName : sourceId }
    if (args.lauf.zeilen.some((z) => z.art === 'twin' && z.sourceId === sourceId && z.grund)) {
      args.lauf.zeilen.push({ ...zeile, stand: 'uebersprungen', grund: 'Twin offen geblieben — der Index laeuft der Datei nicht voraus' })
      continue
    }
    try {
      if (args.schreiben && !(await setzeMetaDokument(ort, sourceId, urheberFelderFuerIndex(args.ausTwins.get(sourceId) ?? args.patches)))) {
        throw new Error('Index-Eintrag nicht mehr vorhanden')
      }
      args.lauf.zeilen.push({ ...zeile, stand: args.schreiben ? 'geschrieben' : 'offen' })
    } catch (error) {
      args.lauf.zeilen.push({ ...zeile, stand: 'fehler', grund: fehlertext(error) })
    }
  }
}
