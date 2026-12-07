/**
 * @fileoverview Template Repository: Fassade der Domaene `templates`.
 *
 * Die Vorlagen-Datei im Library-Ordner ist maszgeblich (templates-contracts §6);
 * dieses Repo haelt ihren Index. Die Daten liegen je nach `KS_DB_MODE` in
 * MongoDB oder PostgreSQL/PGlite (Welle P1, Schnittstelle `template-speicher.ts`).
 * Die Fassade traegt die Regeln, die fuer beide gelten: Kennung
 * `<libraryId>:<name>`, Altbestand mit Kennung `<name>`, Library-Grenze fuer
 * Nicht-Admins.
 *
 * @module repositories
 */

import 'server-only'
import { waehleUmsetzung } from '@/lib/db/umsetzung'
import type { TemplateDocument, TemplateDocKind } from '@/lib/templates/template-types'
import { mongoTemplates } from './template-mongo'
import { sqlTemplates } from './template-sql'
import type { TemplateSpeicher } from './template-speicher'
import { webTemplates } from './template-web'

/** Umsetzung fuer die Library: eigene Datenbank oder ihre Web-Instanz (Welle H2). */
export function templateSpeicher(libraryId: string): Promise<TemplateSpeicher> {
  return waehleUmsetzung({ mongodb: mongoTemplates, postgres: sqlTemplates, webInstanz: webTemplates }, { libraryId })
}

/** Kennung aus Library und Name; diese Kombination ist je Library eindeutig. */
function generateTemplateId(libraryId: string, name: string): string {
  return `${libraryId}:${name}`
}

/**
 * Prueft, ob ein Benutzer Admin ist.
 * TODO: Admin-Check (Admin-Liste oder Clerk-Metadaten); bis dahin ist niemand Admin.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
async function isAdmin(_unused_userEmail: string): Promise<boolean> {
  return false
}

/** Library-Grenze: Admins sehen alles (`undefined`), alle anderen nur ihre Library. */
async function grenze(libraryId: string, userEmail: string, admin?: boolean): Promise<string | undefined> {
  return (admin ?? await isAdmin(userEmail)) ? undefined : libraryId
}

const debug = (...args: unknown[]) => {
  if (process.env.NODE_ENV === 'development') console.debug('[TemplateRepository]', ...args)
}

/** Verwaltet Vorlagen mit Library-basierter Filterung und Berechtigungspruefung. */
export class TemplateRepository {
  /** Alle Vorlagen einer Library (Admin: alle), neueste Aenderung zuerst. */
  static async findByLibraryId(libraryId: string, userEmail: string, isAdmin?: boolean): Promise<TemplateDocument[]> {
    return (await templateSpeicher(libraryId)).liste({ libraryId: await grenze(libraryId, userEmail, isAdmin) })
  }

  /**
   * Vorlagen einer Library nach `kind` (W-A). Bestand OHNE `kind` zaehlt als
   * `schema` (siehe `resolveTemplateDocKind`).
   */
  static async findByLibraryIdAndKind(libraryId: string, kind: TemplateDocKind): Promise<TemplateDocument[]> {
    return (await templateSpeicher(libraryId)).liste({ libraryId, kind })
  }

  /**
   * Eine Vorlage nach Kennung: `<libraryId>:<name>` oder nur `<name>`. Findet
   * auch Altbestand, dessen Kennung nur der Name ist (vor der libraryId-Migration).
   */
  static async findById(templateId: string, libraryId: string, userEmail: string, isAdmin?: boolean): Promise<TemplateDocument | null> {
    const s = await templateSpeicher(libraryId)
    const g = await grenze(libraryId, userEmail, isAdmin)
    const actualId = templateId.includes(':') ? templateId : generateTemplateId(libraryId, templateId)
    let result = await s.finde(actualId, g)
    if (!result && !templateId.includes(':')) {
      // Altbestand: Kennung = Name; immer innerhalb der Library gesucht.
      result = await s.finde(templateId, libraryId)
      if (result) debug('findById: Gefunden mit alter _id, Migration empfohlen')
    }
    debug('findById:', { templateId, libraryId, actualId, admin: g === undefined, found: !!result })
    if (!result && process.env.NODE_ENV === 'development') {
      const vorhanden = await s.liste({ libraryId })
      debug('findById - Templates mit dieser libraryId:', vorhanden.map((t) => ({ _id: t._id, name: t.name })))
    }
    return result
  }

  /** Legt eine Vorlage an; Kennung `<libraryId>:<name>`, Version 1. */
  static async create(template: Omit<TemplateDocument, '_id' | 'createdAt' | 'updatedAt' | 'version'>): Promise<TemplateDocument> {
    const now = new Date()
    const document: TemplateDocument = {
      _id: generateTemplateId(template.libraryId, template.name),
      ...template,
      createdAt: now,
      updatedAt: now,
      version: 1,
    }
    await (await templateSpeicher(template.libraryId)).legeAn(document)
    return document
  }

  /** Aendert eine Vorlage; null, wenn sie fehlt oder ausserhalb der Library liegt. */
  static async update(
    templateId: string,
    libraryId: string,
    updates: Partial<Omit<TemplateDocument, '_id' | 'createdAt' | 'version'>>,
    userEmail: string,
    isAdmin?: boolean,
  ): Promise<TemplateDocument | null> {
    const g = await grenze(libraryId, userEmail, isAdmin)
    const existing = await this.findById(templateId, libraryId, userEmail, g === undefined)
    if (!existing) return null
    return (await templateSpeicher(libraryId)).aendere(existing._id, g, { ...updates, updatedAt: new Date() })
  }

  /** Loescht eine Vorlage; false, wenn sie fehlt oder ausserhalb der Library liegt. */
  static async delete(templateId: string, libraryId: string, userEmail: string, isAdmin?: boolean): Promise<boolean> {
    const g = await grenze(libraryId, userEmail, isAdmin)
    const existing = await this.findById(templateId, libraryId, userEmail, g === undefined)
    if (!existing) return false
    return (await templateSpeicher(libraryId)).loesche(existing._id, g)
  }

  /** Gibt es in der Library eine Vorlage mit diesem Namen (Kennung `<libraryId>:<name>`)? */
  static async exists(name: string, libraryId: string): Promise<boolean> {
    return (await (await templateSpeicher(libraryId)).finde(generateTemplateId(libraryId, name), undefined)) !== null
  }
}
