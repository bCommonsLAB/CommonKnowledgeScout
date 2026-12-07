/**
 * @fileoverview Domaene `templates` in PostgreSQL/PGlite (Welle P1).
 * Schnittstelle in `template-speicher.ts`, Tabelle in `src/lib/db/schema/templates.ts`.
 */

import 'server-only'
import { and, desc, eq, isNull, or, type SQL } from 'drizzle-orm'
import type { Datenbank } from '@/lib/db/postgres'
import { templates } from '@/lib/db/schema'
import type {
  TemplateCreationConfig, TemplateDocKind, TemplateDocument, TemplateMetadataSchema,
} from '@/lib/templates/template-types'
import type { TemplateSpeicher } from './template-speicher'

type Zeile = typeof templates.$inferSelect
type NeueZeile = typeof templates.$inferInsert

function alsDokument(z: Zeile): TemplateDocument {
  return {
    _id: z.id, name: z.name, libraryId: z.libraryId, user: z.userEmail,
    ...(z.kind !== null ? { kind: z.kind as TemplateDocKind } : {}),
    metadata: z.metadata as TemplateMetadataSchema, systemprompt: z.systemprompt, markdownBody: z.markdownBody,
    ...(z.creation !== null ? { creation: z.creation as TemplateCreationConfig } : {}),
    createdAt: z.createdAt, updatedAt: z.updatedAt, version: z.version,
  }
}

/**
 * Felder des Dokuments → Spalten. Pflichtfelder mit `undefined` bleiben weg;
 * `kind` und `creation` werden dann geleert — wie `$set` in MongoDB, das
 * `undefined` als null schreibt (eine Vorlagen-Datei ohne Block `creation`).
 */
function alsSpalten(d: Partial<TemplateDocument>): Partial<NeueZeile> {
  const spalten: Partial<NeueZeile> = {
    id: d._id, name: d.name, libraryId: d.libraryId, userEmail: d.user, kind: d.kind, metadata: d.metadata,
    systemprompt: d.systemprompt, markdownBody: d.markdownBody, creation: d.creation,
    createdAt: d.createdAt, updatedAt: d.updatedAt, version: d.version,
  }
  const gesetzt = Object.fromEntries(Object.entries(spalten).filter(([, w]) => w !== undefined)) as Partial<NeueZeile>
  if ('kind' in d && d.kind === undefined) gesetzt.kind = null
  if ('creation' in d && d.creation === undefined) gesetzt.creation = null
  return gesetzt
}

function mitGrenze(id: string, libraryId: string | undefined): SQL | undefined {
  return libraryId === undefined ? eq(templates.id, id) : and(eq(templates.id, id), eq(templates.libraryId, libraryId))
}

export function sqlTemplates(db: Datenbank): TemplateSpeicher {
  return {
    async liste({ libraryId, kind }) {
      const bedingungen: Array<SQL | undefined> = []
      if (libraryId !== undefined) bedingungen.push(eq(templates.libraryId, libraryId))
      if (kind === 'schema') bedingungen.push(or(eq(templates.kind, 'schema'), isNull(templates.kind)))
      else if (kind === 'wizard') bedingungen.push(eq(templates.kind, 'wizard'))
      const zeilen = await db.select().from(templates).where(and(...bedingungen)).orderBy(desc(templates.updatedAt))
      return zeilen.map(alsDokument)
    },
    async finde(id, libraryId) {
      const [z] = await db.select().from(templates).where(mitGrenze(id, libraryId)).limit(1)
      return z ? alsDokument(z) : null
    },
    async legeAn(doc) {
      await db.insert(templates).values(alsSpalten(doc) as NeueZeile)
    },
    async aendere(id, libraryId, aenderung) {
      const [z] = await db.update(templates).set(alsSpalten(aenderung)).where(mitGrenze(id, libraryId)).returning()
      return z ? alsDokument(z) : null
    },
    async loesche(id, libraryId) {
      return (await db.delete(templates).where(mitGrenze(id, libraryId)).returning({ id: templates.id })).length > 0
    },
  }
}
