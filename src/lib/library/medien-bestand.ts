/**
 * @fileoverview Medien der Library als Kopie im Ordner (ADR 0015, Stufe 2, Entscheid C1).
 *
 * @description
 * Website-Bilder und Bilder mit Bereich (`books`/`sessions`, u. a. aus dem
 * Erfassungs-Wizard) liegen in der Medienablage; Einstellungen und Twins
 * verweisen mit Adresse darauf. Dieser Schritt legt fuer jeden Verweis
 * auf ein Medium DIESER Library eine Kopie unter `.knowledgescout/medien/`
 * ab. Gesucht wird in der Transformation des Index-Eintrags (Frontmatter und
 * Text) und — auf der ersten Seite — in den Einstellungen. Verweise auf eine
 * andere Library zaehlen nur (`fremd`).
 *
 * Kein Sprachmodell, kein Loeschen. Was fehlt, steht als Pfad in der Zeile.
 *
 * @module library/medien-bestand
 */

import { getShadowTwinsBySourceIds } from '@/lib/repositories/shadow-twin-repo'
import { listeIndexDokumente } from '@/lib/repositories/index-dokumente-repo'
import { getVectorCollectionName } from '@/lib/repositories/vector-repo'
import { twinBestandExportOffen } from '@/lib/shadow-twin/shadow-twin-config'
import type { Library } from '@/types/library'
import { waehleIndexTwin } from './index-twin'
import { medienAblagen } from './medien/ablage'
import { findeMedienVerweise, istEigeneLibrary, zeichenketten } from './medien/adressen'
import { legeMedienDateiAb, listeMedienImOrdner, type MedienDatei, type MedienOrdnerProvider } from './medien/ordner'

/**
 * Stand einer Zeile (der schlechteste ihrer Verweise): `keine` = kein Verweis;
 * `fehlt` = Kopie fehlt, Medium liegt in der Ablage; `medium-fehlt` = weder
 * Kopie noch Medium — nicht herzustellen.
 */
export type MedienStand = 'aktuell' | 'keine' | 'fehlt' | 'medium-fehlt' | 'nicht-zuordenbar' | 'fehler'

export interface MedienZeile {
  /** Quelle des Index-Eintrags; `null` = Einstellungen der Library. */
  fileId: string | null
  fileName: string | null
  stand: MedienStand
  /** Verweise auf Medien dieser Library. */
  verweise: number
  /** Pfade unter `.knowledgescout/medien/` ohne Kopie (vor dem Schreiben). */
  fehlt?: string[]
  /** Im Schreiblauf abgelegt. */
  abgelegt?: number
  /** Verweise ohne Medium in der Ablage. */
  mediumFehlt?: string[]
  /** Verweise auf Medien einer anderen Library (Adressen). */
  fremd?: string[]
  grund?: string
}

export interface MedienLauf {
  zeilen: MedienZeile[]
  zaehler: Record<MedienStand, number>
  abgelegt: number
  weiterAb: string | null
}

export const MEDIEN_STAENDE: readonly MedienStand[] = ['aktuell', 'keine', 'fehlt', 'medium-fehlt', 'nicht-zuordenbar', 'fehler']

export interface MedienAuftrag {
  library: Library
  provider: MedienOrdnerProvider
  schreiben: boolean
  fileIds?: string[]
  ab?: string
  anzahl: number
}

interface Lauf {
  auftrag: MedienAuftrag
  imOrdner: Map<string, MedienDatei>
  ablage: ReturnType<typeof medienAblagen>
}

/** Gleicht die Verweise eines Textes mit dem Ordner ab; legt im Schreiblauf fehlende Kopien ab. */
async function gleicheVerweiseAb(lauf: Lauf, texte: string[], zeile: Pick<MedienZeile, 'fileId' | 'fileName'>): Promise<MedienZeile> {
  const { library, provider, schreiben } = lauf.auftrag
  const verweise = texte.flatMap(findeMedienVerweise)
  const fremd = [...new Set(verweise.filter((v) => !istEigeneLibrary(v, library.id)).map((v) => v.adresse))]
  const pfade = [...new Set(verweise.filter((v) => istEigeneLibrary(v, library.id)).map((v) => v.pfad))].sort()
  const fehlt: string[] = []
  const mediumFehlt: string[] = []
  let abgelegt = 0
  for (const pfad of pfade) {
    if (lauf.imOrdner.has(pfad)) continue
    const { store, ablagePfad } = lauf.ablage(pfad, library.id)
    if (!(await store.exists(ablagePfad))) {
      mediumFehlt.push(pfad)
      continue
    }
    fehlt.push(pfad)
    if (!schreiben) continue
    const { buffer, contentType } = await store.downloadBuffer(ablagePfad)
    await legeMedienDateiAb({ provider, pfad, buffer, contentType })
    lauf.imOrdner.set(pfad, { id: '', bytes: buffer.length })
    abgelegt++
  }
  const stand: MedienStand = pfade.length === 0 ? 'keine' : mediumFehlt.length > 0 ? 'medium-fehlt' : fehlt.length > 0 ? 'fehlt' : 'aktuell'
  return {
    ...zeile, stand, verweise: pfade.length,
    ...(fehlt.length ? { fehlt } : {}), ...(abgelegt ? { abgelegt } : {}),
    ...(mediumFehlt.length ? { mediumFehlt, grund: 'Medium weder im Ordner noch in der Medienablage — Verweis zeigt ins Leere' } : {}),
    ...(fremd.length ? { fremd } : {}),
  }
}

/** Prueft (`schreiben: false`) oder legt die Medien-Kopien einer Seite von Dokumenten im Index ab. */
export async function gleicheMedienAb(auftrag: MedienAuftrag): Promise<MedienLauf> {
  const { library } = auftrag
  if (twinBestandExportOffen(library)) {
    throw new Error('Twins liegen noch nicht im Verzeichnis (twins.exportOffen) — erst twins: "exportieren" abschliessen')
  }
  const lauf: Lauf = { auftrag, imOrdner: await listeMedienImOrdner(auftrag.provider), ablage: medienAblagen(library.config) }
  const zeilen: MedienZeile[] = []
  const fahre = async (zeile: Pick<MedienZeile, 'fileId' | 'fileName'>, texte: () => string[] | { grund: string }) => {
    try {
      const t = texte()
      zeilen.push(Array.isArray(t) ? await gleicheVerweiseAb(lauf, t, zeile) : { ...zeile, stand: 'nicht-zuordenbar', verweise: 0, grund: t.grund })
    } catch (error) {
      // Ein Dokument darf den Lauf nicht abbrechen; der Grund steht in der Zeile.
      zeilen.push({ ...zeile, stand: 'fehler', verweise: 0, grund: error instanceof Error ? error.message : String(error) })
    }
  }
  // Einstellungen nur auf der ersten Seite einer ganzen Library — nicht beim Nachzug einzelner Dokumente.
  if (auftrag.fileIds === undefined && auftrag.ab === undefined) {
    await fahre({ fileId: null, fileName: '.knowledgescout/library.json' }, () => zeichenketten(library.config ?? {}))
  }
  const seite = await listeIndexDokumente({
    libraryKey: getVectorCollectionName(library), libraryId: library.id, fileIds: auftrag.fileIds, ab: auftrag.ab, anzahl: auftrag.anzahl,
  })
  const twins = await getShadowTwinsBySourceIds({ libraryId: library.id, sourceIds: seite.dokumente.map((d) => d.fileId) })
  for (const dok of seite.dokumente) {
    await fahre({ fileId: dok.fileId, fileName: dok.fileName }, () => {
      const wahl = waehleIndexTwin(twins.get(dok.fileId), dok)
      return wahl.eindeutig ? [wahl.twin.markdown] : { grund: wahl.grund }
    })
  }
  const zaehler = Object.fromEntries(MEDIEN_STAENDE.map((s) => [s, 0])) as Record<MedienStand, number>
  for (const z of zeilen) zaehler[z.stand] += 1
  return { zeilen, zaehler, abgelegt: zeilen.reduce((n, z) => n + (z.abgelegt ?? 0), 0), weiterAb: seite.weiterAb }
}
