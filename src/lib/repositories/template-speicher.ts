/**
 * @fileoverview Schnittstelle der Domaene `templates` (Welle P1).
 *
 * Zwei Umsetzungen: MongoDB (`template-mongo.ts`, Server) und SQL
 * (`template-sql.ts`, PostgreSQL/PGlite); Fassade ist `TemplateRepository`
 * (`template-repo.ts`), die Wahl trifft `src/lib/db/umsetzung.ts`.
 *
 * `libraryId: undefined` heisst ueberall: ohne Library-Grenze (Admin-Sicht).
 */

import 'server-only'
import type { TemplateDocKind, TemplateDocument } from '@/lib/templates/template-types'

export type TemplateAenderung = Partial<Omit<TemplateDocument, '_id' | 'createdAt' | 'version'>> & { updatedAt: Date }

export interface TemplateSpeicher {
  /** Vorlagen, neueste Aenderung zuerst. `kind: 'schema'` umfasst Bestand ohne `kind`. */
  liste(filter: { libraryId?: string; kind?: TemplateDocKind }): Promise<TemplateDocument[]>
  /** Vorlage mit genau dieser Kennung (`_id`), in der Library oder ohne Grenze. */
  finde(id: string, libraryId: string | undefined): Promise<TemplateDocument | null>
  /** Wirft, wenn Kennung oder Name in der Library schon vergeben sind. */
  legeAn(doc: TemplateDocument): Promise<void>
  /** Setzt die Felder wie `$set`; null, wenn die Vorlage fehlt. `kind`/`creation` mit `undefined` werden geleert. */
  aendere(id: string, libraryId: string | undefined, aenderung: TemplateAenderung): Promise<TemplateDocument | null>
  loesche(id: string, libraryId: string | undefined): Promise<boolean>
}
