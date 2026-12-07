/**
 * @fileoverview Hilfen der SQL-Umsetzung des Twin-Index (Welle P5): Zeile ↔
 * Twin-Dokument und Schreiben an einem Ort im JSON von `artifacts`.
 */

import 'server-only'
import { sql, type SQL } from 'drizzle-orm'
import { shadowTwins as t } from '@/lib/db/schema'
import type { ArtifactKey } from '@/lib/shadow-twin/artifact-types'
import type { ShadowTwinCheckStand, ShadowTwinDocument } from './shadow-twin-repo'
import { buildArtifactPath } from './shadow-twin-speicher'

export type TwinZeile = typeof t.$inferSelect

/**
 * Wie der MongoDB-Treiber ohne `ignoreUndefined`: `undefined` in Objekten und
 * Listen wird `null` (JSON liesse das Feld sonst weg).
 */
export function wieBson<T>(wert: T): T {
  return JSON.parse(JSON.stringify(wert, (_k, v: unknown) => (v === undefined ? null : v))) as T
}

/** JSON-Wert als Parameter vom Typ jsonb. */
export function jsonb(wert: unknown): SQL {
  return sql`${JSON.stringify(wieBson(wert))}::jsonb`
}

/** Schluessel unter `artifacts` (der Punkt-Pfad ohne `artifacts.`). */
export function artefaktPfad(key: ArtifactKey): string[] {
  return buildArtifactPath(key).split('.').slice(1)
}

/**
 * `basis` mit `objekt` an `pfad` zusammengefuehrt; fehlende Ebenen entstehen
 * leer — wie `$set` auf einen Punkt-Pfad in MongoDB.
 */
export function mischeAmPfad(basis: SQL, pfad: string[], objekt: SQL): SQL {
  const sicher = sql`coalesce(${basis}, '{}'::jsonb)`
  if (pfad.length === 0) return sql`(${sicher} || ${objekt})`
  const [kopf, ...rest] = pfad
  return sql`(${sicher} || jsonb_build_object(${kopf}::text, ${mischeAmPfad(sql`(${basis} -> ${kopf}::text)`, rest, objekt)}))`
}

/** Setzt `wert` als Blatt am Pfad: neue Ebenen fuer die Eltern, das Blatt wird ersetzt. */
export function setzeAmPfad(basis: SQL, pfad: string[], wert: SQL): SQL {
  const eltern = pfad.slice(0, -1)
  return mischeAmPfad(basis, eltern, sql`jsonb_build_object(${pfad[pfad.length - 1]}::text, ${wert})`)
}

/** Der Pfad als `text[]`-Literal fuer `#>` und `#-`. */
export function pfadLiteral(pfad: string[]): SQL {
  return sql`ARRAY[${sql.join(pfad.map((teil) => sql`${teil}::text`), sql`, `)}]::text[]`
}

/** Dasselbe Objekt im Speicher, Blatt an `pfad` gesetzt (fuer das Anlegen). */
export function objektMitPfad(pfad: string[], wert: unknown): Record<string, unknown> {
  const wurzel: Record<string, unknown> = {}
  let ziel = wurzel
  for (const teil of pfad.slice(0, -1)) {
    const neu: Record<string, unknown> = {}
    ziel[teil] = neu
    ziel = neu
  }
  ziel[pfad[pfad.length - 1]] = wert
  return wurzel
}

/** Zeile → Twin-Dokument wie aus MongoDB (ohne `_id`); leere Spalten fehlen. */
export function alsTwin(z: TwinZeile): ShadowTwinDocument {
  const doc: Record<string, unknown> = { libraryId: z.libraryId, sourceId: z.sourceId }
  const felder: Array<[string, unknown]> = [
    ['sourceName', z.sourceName], ['parentId', z.parentId], ['userEmail', z.userEmail], ['artifacts', z.artifacts],
    ['binaryFragments', z.binaryFragments], ['filesystemSync', z.filesystemSync], ['compositeSources', z.compositeSources],
    ['checkStand', z.checkStand as ShadowTwinCheckStand | null], ['sourceContentHash', z.sourceContentHash],
    ['sourceSize', z.sourceSize], ['sourceHashedAt', z.sourceHashedAt], ['sourceFrontmatter', z.sourceFrontmatter],
    ['createdAt', z.createdAt], ['updatedAt', z.updatedAt],
  ]
  for (const [feld, wert] of felder) if (wert !== null && wert !== undefined) doc[feld] = wert
  return doc as unknown as ShadowTwinDocument
}

/** Twin-Dokument → Zeile zum Anlegen. */
export function alsZeile(doc: ShadowTwinDocument): typeof t.$inferInsert {
  const d = wieBson(doc)
  return {
    libraryId: d.libraryId, sourceId: d.sourceId, sourceName: d.sourceName ?? null, parentId: d.parentId ?? null,
    userEmail: d.userEmail ?? null, artifacts: d.artifacts ?? null, binaryFragments: d.binaryFragments ?? null,
    filesystemSync: d.filesystemSync ?? null, compositeSources: d.compositeSources ?? null, checkStand: d.checkStand ?? null,
    sourceContentHash: d.sourceContentHash ?? null, sourceSize: d.sourceSize ?? null, sourceHashedAt: d.sourceHashedAt ?? null,
    sourceFrontmatter: d.sourceFrontmatter ?? null, createdAt: d.createdAt, updatedAt: d.updatedAt,
  }
}

/** Spalten ohne `binary_fragments` und `source_frontmatter` (Familien-Seite). */
export const OHNE_FRAGMENTE = {
  libraryId: t.libraryId, sourceId: t.sourceId, sourceName: t.sourceName, parentId: t.parentId, userEmail: t.userEmail,
  artifacts: t.artifacts, filesystemSync: t.filesystemSync, compositeSources: t.compositeSources, checkStand: t.checkStand,
  sourceContentHash: t.sourceContentHash, sourceSize: t.sourceSize, sourceHashedAt: t.sourceHashedAt,
  createdAt: t.createdAt, updatedAt: t.updatedAt,
}
