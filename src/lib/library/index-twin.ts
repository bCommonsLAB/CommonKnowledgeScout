/**
 * @fileoverview Welcher Twin gehoert zu einem Dokument im Index? (ADR 0015, Stufe 1)
 *
 * @description
 * Der Index-Eintrag einer Quelle entsteht aus EINER Transformation. Welche,
 * steht am Eintrag nur, wenn der Twin-Kern (`template`, `language`) beim
 * Ingest schon gestempelt war. Aelterer Bestand traegt die Angabe nicht.
 * Diese Funktion waehlt nur, was eindeutig ist; alles andere ist ein
 * benannter Grund — es wird nie die „neueste" oder „erste" Transformation
 * geraten (`no-silent-fallbacks.md`).
 *
 * @module library/index-twin
 */

import type { ShadowTwinDocument } from '@/lib/repositories/shadow-twin-repo'

export interface IndexTwin {
  vorlage: string
  sprache: string
  markdown: string
  /** Aenderungsstand des Artefakts in der Datenbank (ISO). */
  updatedAt: string
  sourceName: string
  parentId: string
  /** Twin-Ordner laut Datenbank; null = dort nicht vermerkt. */
  ordnerId: string | null
}

export type IndexTwinWahl = { eindeutig: true; twin: IndexTwin } | { eindeutig: false; grund: string }

export function waehleIndexTwin(
  doc: ShadowTwinDocument | undefined,
  hinweis: { vorlage: string | null; sprache: string | null },
): IndexTwinWahl {
  if (!doc) return { eindeutig: false, grund: 'Kein Twin zu dieser Quelle in der Datenbank' }
  const alle: Array<{ vorlage: string; sprache: string }> = []
  for (const [vorlage, sprachen] of Object.entries(doc.artifacts?.transformation ?? {})) {
    for (const [sprache, record] of Object.entries(sprachen ?? {})) {
      if (record && typeof record.markdown === 'string') alle.push({ vorlage, sprache })
    }
  }
  if (alle.length === 0) return { eindeutig: false, grund: 'Twin ohne Transformation — der Index-Eintrag laesst sich keinem Twin zuordnen' }

  let wahl = alle.find((a) => a.vorlage === hinweis.vorlage && a.sprache === hinweis.sprache)
  if (!wahl && alle.length === 1) wahl = alle[0]
  if (!wahl && hinweis.vorlage) {
    const derVorlage = alle.filter((a) => a.vorlage === hinweis.vorlage)
    if (derVorlage.length === 1) wahl = derVorlage[0]
  }
  if (!wahl) {
    const liste = alle.map((a) => `${a.vorlage}/${a.sprache}`).join(', ')
    return {
      eindeutig: false,
      grund: `${alle.length} Transformationen (${liste}), der Index-Eintrag nennt keine davon eindeutig — index_aktualisieren traegt die Angabe nach`,
    }
  }
  const record = doc.artifacts.transformation?.[wahl.vorlage]?.[wahl.sprache]
  if (!record) return { eindeutig: false, grund: 'Transformation nicht lesbar' }
  if (!doc.sourceName || !doc.parentId) {
    return { eindeutig: false, grund: 'Twin ohne Dateinamen oder Ordner der Quelle in der Datenbank' }
  }
  return {
    eindeutig: true,
    twin: {
      vorlage: wahl.vorlage, sprache: wahl.sprache, markdown: record.markdown, updatedAt: record.updatedAt,
      sourceName: doc.sourceName, parentId: doc.parentId,
      ordnerId: doc.filesystemSync?.shadowTwinFolderId ?? null,
    },
  }
}
