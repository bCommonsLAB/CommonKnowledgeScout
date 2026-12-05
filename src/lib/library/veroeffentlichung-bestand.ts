/**
 * @fileoverview Veroeffentlichungsstand je Dokument im Frontmatter des Twins (ADR 0015, Stufe 1).
 *
 * @description
 * Welche Dokumente im Index stehen und welche fuer Besucher sichtbar sind,
 * fuehrte bisher nur die Datenbank. Dieser Schritt gleicht den Stand mit dem
 * Frontmatter der Transformation ab (`indexed`, `indexed_at`,
 * `publication_status`, `published_at`, `published_by`) — pruefend oder
 * schreibend. Verglichen wird das Frontmatter der Twin-Datei im Twin-Ordner,
 * nicht der Stand der Datenbank: Aus der Datei baut `bibliothek_aus_verzeichnis`
 * auf (Stufe 2). Geschrieben wird ueber denselben Weg wie die Kuration:
 * Drift-Guard, dann Feld-Patch in Datenbank UND Twin-Datei
 * (`ShadowTwinService.patchArtifactFrontmatter`); der Text des Twins bleibt.
 * Liegt die Twin-Datei nicht im Twin-Ordner, wird NICHTS geschrieben, auch
 * nicht in die Datenbank: Sie liefe sonst der Datei voraus.
 *
 * Library-weite Einstellungen der Veroeffentlichung (`publicPublishing`)
 * stehen in `.knowledgescout/library.json`.
 *
 * @module library/veroeffentlichung-bestand
 */

import { parseFrontmatter } from '@/lib/markdown/frontmatter'
import { listeIndexDokumente } from '@/lib/repositories/index-dokumente-repo'
import { findeIndexVermerke } from '@/lib/repositories/shadow-twin-index-vermerk'
import { getShadowTwinsBySourceIds, type ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'
import { getVectorCollectionName } from '@/lib/repositories/vector-repo'
import { resolveArtifact } from '@/lib/shadow-twin/artifact-resolver'
import { checkMirrorAndResolveTarget, type CurationMirrorTarget } from '@/lib/shadow-twin/curation-patch'
import { ShadowTwinService } from '@/lib/shadow-twin/store/shadow-twin-service'
import type { TwinPublicationField } from '@/lib/shadow-twin/twin-core-fields'
import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'
import { waehleIndexTwin } from './index-twin'
import { abweichendeFelder, sollFelderImIndex, sollFelderNichtImIndex, type VeroeffentlichungFelder } from './veroeffentlichung-felder'

/** `datei-fehlt`: Die Twin-Datei liegt nicht im Twin-Ordner (Alt-Form neben der Quelle oder gar nicht). */
export type VeroeffentlichungStand = 'gleich' | 'abweichend' | 'datei-fehlt' | 'nicht-zuordenbar' | 'fehler'

export interface VeroeffentlichungZeile {
  fileId: string
  fileName: string | null
  /** Stand VOR einem Schreiben. */
  stand: VeroeffentlichungStand
  /** false = Twin traegt `indexed: true`, das Dokument steht aber nicht mehr im Index. */
  imIndex: boolean
  abweichend?: TwinPublicationField[]
  /** Nur im Schreiblauf: Datenbank und Twin-Datei im Twin-Ordner sind geschrieben. */
  geschrieben?: 'twin_folder'
  /** Nichts geprueft bzw. geschrieben, weil die Twin-Datei nicht im Twin-Ordner liegt; `grund` nennt den naechsten Schritt. */
  uebersprungen?: Exclude<CurationMirrorTarget, 'twin_folder'>
  grund?: string
}

export interface VeroeffentlichungLauf {
  zeilen: VeroeffentlichungZeile[]
  zaehler: Record<VeroeffentlichungStand, number>
  geschrieben: number
  uebersprungen: number
  weiterAb: string | null
}

export interface VeroeffentlichungAuftrag {
  library: Library
  userEmail: string
  provider: StorageProvider
  schreiben: boolean
  fileIds?: string[]
  ab?: string
  anzahl: number
}

async function gleicheAb(
  auftrag: VeroeffentlichungAuftrag, doc: ShadowTwinDocument | undefined,
  ziel: { fileId: string; fileName: string | null; imIndex: boolean; hinweis: { vorlage: string | null; sprache: string | null } },
  soll: () => VeroeffentlichungFelder,
): Promise<VeroeffentlichungZeile> {
  const zeile = { fileId: ziel.fileId, fileName: ziel.fileName, imIndex: ziel.imIndex }
  try {
    const wahl = waehleIndexTwin(doc, ziel.hinweis)
    if (!wahl.eindeutig || !doc) return { ...zeile, stand: 'nicht-zuordenbar', grund: wahl.eindeutig ? 'Kein Twin' : wahl.grund }
    const { twin } = wahl
    const felder = soll()
    const artifact = { kind: 'transformation' as const, targetLanguage: twin.sprache, templateName: twin.vorlage }
    // Verglichen wird die Twin-Datei im Twin-Ordner — aus ihr baut bibliothek_aus_verzeichnis auf, nicht aus der Datenbank.
    const datei = await resolveArtifact(auftrag.provider, {
      sourceItemId: doc.sourceId, sourceName: doc.sourceName, parentId: doc.parentId,
      targetLanguage: artifact.targetLanguage, templateName: artifact.templateName, preferredKind: 'transformation',
    })
    if (!datei || datei.location !== 'dotFolder') {
      const ort = datei ? 'skipped_legacy_sidecar' : 'skipped_no_folder'
      return {
        ...zeile, stand: 'datei-fehlt', uebersprungen: ort,
        grund: `Twin-Datei liegt nicht im Twin-Ordner (${ort}) — erst twins: "exportieren", nichts geprueft oder geschrieben`,
      }
    }
    const dateiMarkdown = await (await auftrag.provider.getBinary(datei.fileId)).blob.text()
    const abweichend = abweichendeFelder(parseFrontmatter(dateiMarkdown).meta, felder)
    if (abweichend.length === 0) return { ...zeile, stand: 'gleich' }
    if (!auftrag.schreiben) return { ...zeile, stand: 'abweichend', abweichend }

    // Wirft MirrorDriftError, wenn die Twin-Datei im Ordner von der Datenbank abweicht — dann wird nichts ueberschrieben.
    const spiegel = await checkMirrorAndResolveTarget({ provider: auftrag.provider, doc, artifact, mongoMarkdown: twin.markdown })
    if (spiegel.mirror !== 'twin_folder') {
      return {
        ...zeile, stand: 'abweichend', abweichend, uebersprungen: spiegel.mirror,
        grund: `Twin-Datei liegt nicht im Twin-Ordner (${spiegel.mirror}) — erst twins: "exportieren", nichts geschrieben`,
      }
    }
    const service = new ShadowTwinService({
      library: auftrag.library, userEmail: auftrag.userEmail, sourceId: doc.sourceId,
      sourceName: doc.sourceName, parentId: doc.parentId, provider: auftrag.provider,
    })
    await service.patchArtifactFrontmatter({
      ...artifact, patches: felder,
      shadowTwinFolderId: spiegel.shadowTwinFolderId, knownMirrorFile: spiegel.mirrorFile,
    })
    return { ...zeile, stand: 'abweichend', abweichend, geschrieben: 'twin_folder' }
  } catch (error) {
    // Ein Dokument darf den Lauf nicht abbrechen; der Grund steht in der Zeile.
    return { ...zeile, stand: 'fehler', grund: error instanceof Error ? error.message : String(error) }
  }
}

/** Twins mit `indexed: true`, deren Quelle kein Meta-Dokument mehr hat. */
async function nichtMehrImIndex(auftrag: VeroeffentlichungAuftrag, libraryKey: string): Promise<VeroeffentlichungZeile[]> {
  const vermerke = await findeIndexVermerke(auftrag.library.id, auftrag.fileIds)
  if (vermerke.length === 0) return []
  const sourceIds = [...new Set(vermerke.map((v) => v.sourceId))]
  const imIndex = new Set<string>()
  let ab: string | undefined
  do {
    const seite = await listeIndexDokumente({ libraryKey, libraryId: auftrag.library.id, fileIds: sourceIds, ab, anzahl: 500 })
    for (const dok of seite.dokumente) imIndex.add(dok.fileId)
    ab = seite.weiterAb ?? undefined
  } while (ab !== undefined)
  const verwaist = vermerke.filter((v) => !imIndex.has(v.sourceId))
  const twins = await getShadowTwinsBySourceIds({ libraryId: auftrag.library.id, sourceIds: verwaist.map((v) => v.sourceId) })
  const zeilen: VeroeffentlichungZeile[] = []
  for (const v of verwaist) {
    zeilen.push(await gleicheAb(
      auftrag, twins.get(v.sourceId),
      { fileId: v.sourceId, fileName: v.sourceName, imIndex: false, hinweis: { vorlage: v.vorlage, sprache: v.sprache } },
      sollFelderNichtImIndex,
    ))
  }
  return zeilen
}

/**
 * Prueft (`schreiben: false`) oder schreibt den Veroeffentlichungsstand einer
 * Seite von Dokumenten. Auf der ersten Seite (ohne `ab`) kommen die Twins dazu,
 * die noch „im Index" vermerken, obwohl das Dokument dort nicht mehr steht.
 */
export async function gleicheVeroeffentlichungAb(auftrag: VeroeffentlichungAuftrag): Promise<VeroeffentlichungLauf> {
  const { library } = auftrag
  const libraryKey = getVectorCollectionName(library)
  const seite = await listeIndexDokumente({ libraryKey, libraryId: library.id, fileIds: auftrag.fileIds, ab: auftrag.ab, anzahl: auftrag.anzahl })
  const twins = await getShadowTwinsBySourceIds({ libraryId: library.id, sourceIds: seite.dokumente.map((d) => d.fileId) })
  const zeilen: VeroeffentlichungZeile[] = []
  for (const dok of seite.dokumente) {
    zeilen.push(await gleicheAb(
      auftrag, twins.get(dok.fileId),
      { fileId: dok.fileId, fileName: dok.fileName, imIndex: true, hinweis: dok },
      () => sollFelderImIndex(dok),
    ))
  }
  if (auftrag.ab === undefined) zeilen.push(...await nichtMehrImIndex(auftrag, libraryKey))
  const zaehler: Record<VeroeffentlichungStand, number> = { gleich: 0, abweichend: 0, 'datei-fehlt': 0, 'nicht-zuordenbar': 0, fehler: 0 }
  for (const zeile of zeilen) zaehler[zeile.stand] += 1
  return { zeilen, zaehler, geschrieben: zeilen.filter((z) => z.geschrieben).length,
    uebersprungen: zeilen.filter((z) => z.uebersprungen).length, weiterAb: seite.weiterAb }
}
