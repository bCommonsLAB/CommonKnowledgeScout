/**
 * @fileoverview Veroeffentlichungsstand eines Dokuments als Frontmatter-Felder (ADR 0015, Stufe 1).
 *
 * @description
 * Reine Funktionen: Stand des Index → Soll-Felder im Frontmatter der
 * Transformation (flach, snake_case, `TWIN_PUBLICATION_FIELDS`). `null` heisst:
 * Das Feld steht nicht im Frontmatter. Die Felder bilden ab, was die Instanz
 * fuehrt — ein fehlender Status wird nicht zu `published` ergaenzt.
 *
 * @module library/veroeffentlichung-felder
 */

import type { IndexDokument } from '@/lib/repositories/index-dokumente-repo'
import { TWIN_PUBLICATION_FIELDS, type TwinPublicationField } from '@/lib/shadow-twin/twin-core-fields'

export type VeroeffentlichungFelder = Record<TwinPublicationField, string | boolean | null>

const STATUS = new Set(['draft', 'published'])

function text(wert: unknown): string | null {
  return typeof wert === 'string' && wert.trim() !== '' ? wert : null
}

/** Wirft bei einem Status, den die Anwendung nicht kennt. */
export function sollFelderImIndex(dok: Pick<IndexDokument, 'upsertedAt' | 'publication'>): VeroeffentlichungFelder {
  const status = dok.publication?.status
  if (status !== undefined && status !== null && (typeof status !== 'string' || !STATUS.has(status))) {
    throw new Error(`Unbekannter Veroeffentlichungs-Status am Index-Eintrag: "${String(status)}"`)
  }
  return {
    indexed: true,
    indexed_at: dok.upsertedAt,
    publication_status: typeof status === 'string' ? status : null,
    published_at: text(dok.publication?.publishedAt),
    published_by: text(dok.publication?.publishedBy),
  }
}

/** Dokument steht nicht (mehr) im Index: Vermerk auf `false`, alles andere entfaellt. */
export function sollFelderNichtImIndex(): VeroeffentlichungFelder {
  return { indexed: false, indexed_at: null, publication_status: null, published_at: null, published_by: null }
}

/** Felder, in denen das Frontmatter vom Soll abweicht. Fehlend, `null` und leerer Text gelten als „nicht gesetzt". */
export function abweichendeFelder(frontmatter: Record<string, unknown>, soll: VeroeffentlichungFelder): TwinPublicationField[] {
  const gesetzt = (wert: unknown): unknown => (wert === undefined || wert === null || wert === '' ? null : wert)
  return TWIN_PUBLICATION_FIELDS.filter((feld) => gesetzt(frontmatter[feld]) !== gesetzt(soll[feld]))
}
