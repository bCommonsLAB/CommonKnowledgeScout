/**
 * @fileoverview MongoDB Template Service - Server-side only
 * 
 * @description
 * Server-side MongoDB operations for templates.
 * Diese Datei darf NICHT in Client-Komponenten importiert werden!
 * Verwende stattdessen die API-Routes (/api/templates).
 */

import type { TemplateDocument, TemplateMetadataField, TemplateMetadataSchema } from './template-types'
import { TemplateRepository } from '@/lib/repositories/template-repo'
import { parseTemplate } from './template-parser'
import { injectCreationIntoFrontmatter } from './template-frontmatter-utils'
import { describeField } from './default-templates'
import { validateTemplateIntegrity, TemplateIntegrityError } from './template-integrity'
import { BASE_REQUIRED_FIELDS } from '@/lib/detail-view-types/base-fields'
import { getRequiredFields, isValidDetailViewType } from '@/lib/detail-view-types/registry'
import { isTechnicalField } from '@/lib/detail-view-types/content-fields'
import { partitionTemplateDocsByKind } from '@/lib/creation/wizard-flow-entity'

// ═══════════════════════════════════════════════════════════════════════════════
// ANTWORTSCHEMA-GENERIERUNG
// 
// Das LLM verwendet das "Antwortschema:" im Systemprompt als Vorlage für die 
// JSON-Struktur. Früher wurde dieses manuell im Systemprompt gepflegt, was zu
// Inkonsistenzen führte (z.B. "handlungsfeld" im Schema, aber "category" in Metadata).
//
// Jetzt wird das Schema AUTOMATISCH aus den Metadaten-Feldern generiert und am
// Ende des Systemprompts eingefügt. Ein manuell geschriebenes Schema wird erkannt
// und entfernt, um Duplikate zu vermeiden.
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Generiert ein JSON-Schema-Objekt aus Template-Metadaten-Feldern.
 * 
 * Das Schema wird als Prosa-Block formatiert, damit das LLM die erwartete
 * Struktur der Antwort kennt.
 * 
 * @param fields Template-Metadaten-Felder
 * @returns Formatiertes Schema als String
 */
function generateResponseSchemaFromFields(fields: TemplateMetadataField[]): string {
  const schemaObj: Record<string, string> = {}
  
  for (const field of fields) {
    // Hardcodierte Felder (ohne {{}} Placeholder) NICHT ins LLM-Schema aufnehmen.
    // Diese haben description === '' und sind System-Parameter (z.B. detailViewType, docType
    // ohne Placeholder), die das LLM nicht ausfüllen soll.
    // Ohne diesen Filter wird z.B. detailViewType als nacktes "string"-Feld gesendet
    // und das LLM ändert "session" eigenmächtig zu "video".
    if (!field.description || field.description.trim() === '') {
      continue
    }

    // Verwende variable als Key (oder key als Fallback)
    const key = field.variable || field.key
    
    // Bestimme Typ-Beschreibung basierend auf rawValue oder description
    let typeDesc = 'string'
    const raw = field.rawValue || ''
    const desc = field.description || ''
    
    // Spezialtypen erkennen
    if (raw.includes('[]') || desc.toLowerCase().includes('array')) {
      typeDesc = 'string[]'
    } else if (raw.includes('number') || desc.toLowerCase().includes('zahl') || desc.toLowerCase().includes('nummer')) {
      typeDesc = 'number | null'
    } else if (desc) {
      // Beschreibung als Typ-Hinweis verwenden
      // WICHTIG: Limit auf 200 Zeichen erhöht, damit präzise Enum-Werte und
      // Formatvorgaben (z.B. "preisliste | produktdatenblatt | ...") nicht abgeschnitten werden.
      // Das alte Limit von 60 Zeichen hat dazu geführt, dass der Secretary Service
      // weniger präzise Feldbeschreibungen bekam als im Template formuliert.
      const shortDesc = desc.length > 200 ? desc.substring(0, 197) + '...' : desc
      typeDesc = `string (${shortDesc})`
    }
    
    schemaObj[key] = typeDesc
  }
  
  // Formatiere als lesbaren JSON-String
  const lines = Object.entries(schemaObj).map(([key, type]) => `  "${key}": "${type}"`)
  return `{\n${lines.join(',\n')}\n}`
}

/**
 * Prüft ob der Systemprompt bereits ein handgeschriebenes Response-Schema enthält.
 * 
 * Erkennt typische Marker wie "Antwortschema", "Response Schema" oder
 * JSON-Bloecke mit geschweiften Klammern nach Schema-Ueberschriften.
 * 
 * @param systemprompt Systemprompt-Text
 * @returns true wenn ein handgeschriebenes Schema erkannt wurde
 */
function hasHandwrittenResponseSchema(systemprompt: string): boolean {
  if (!systemprompt) return false
  const lower = systemprompt.toLowerCase()
  // Typische Schema-Marker in Templates (deutsch und englisch)
  return (
    lower.includes('antwortschema') ||
    lower.includes('response schema') ||
    lower.includes('response format')
  )
}

/**
 * Fuegt das automatisch generierte Antwortschema zum Systemprompt hinzu,
 * ABER NUR wenn der Systemprompt kein handgeschriebenes Schema enthaelt.
 * 
 * Templates mit praezisem, handgeschriebenem Schema (z.B. verschachtelte
 * chapters-Struktur, Enum-Typen) behalten ihr Schema unveraendert.
 * Templates ohne Schema bekommen eines aus den Frontmatter-Feldern generiert.
 * 
 * @param systemprompt Original-Systemprompt (wird nicht verändert)
 * @param fields Template-Metadaten-Felder
 * @returns Systemprompt, ggf. mit generiertem Schema am Ende
 */
function appendGeneratedResponseSchema(
  systemprompt: string,
  fields: TemplateMetadataField[]
): string {
  if (!systemprompt || fields.length === 0) {
    return systemprompt
  }
  
  // Wenn der Systemprompt bereits ein handgeschriebenes Schema enthaelt,
  // dieses respektieren und KEIN auto-generiertes anhaengen.
  // Grund: Handgeschriebene Schemas koennen verschachtelte Typen (z.B. chapters),
  // praezise Enums und Union-Types enthalten, die das auto-generierte Schema
  // nicht abbilden kann und sonst widersprüchlich ueberschreiben wuerde.
  if (hasHandwrittenResponseSchema(systemprompt)) {
    return systemprompt
  }
  
  // Kein handgeschriebenes Schema vorhanden: auto-generieren aus Frontmatter-Feldern
  const generatedSchema = generateResponseSchemaFromFields(fields)
  
  const schemaSection = `

---
IMPORTANT - Binding response schema (auto-generated from template metadata):
Use AT LEAST these field names in your JSON response.
If REQUIRED FIELDS contains additional template variables (e.g. from markdown body),
include them as well:

${generatedSchema}`
  
  return systemprompt + schemaSection
}

/**
 * Lädt alle **Schema**-Templates einer Library aus MongoDB.
 *
 * W-A-3: Herausgelöste Wizard-Flow-Entitäten (`kind:'wizard'`) werden hier
 * ausgeschlossen — diese Liste speist Schema-Editor und Inhaltstyp-Ableitung,
 * ein Flow ist kein Schema. (Bestand ohne `kind` bleibt enthalten = `schema`.)
 *
 * @param libraryId Library-ID
 * @param userEmail User-Email für Berechtigungsprüfung
 * @param isAdmin Optional: Ob User Admin ist
 * @returns Array von Schema-Template-Dokumenten
 */
export async function listTemplatesFromMongoDB(
  libraryId: string,
  userEmail: string,
  isAdmin?: boolean
): Promise<TemplateDocument[]> {
  const docs = await TemplateRepository.findByLibraryId(libraryId, userEmail, isAdmin)
  return partitionTemplateDocsByKind(docs).schemas
}

/**
 * Lädt die **Wizard-Flow-Entitäten** (`kind:'wizard'`) einer Library (W-A-3).
 * Gegenstück zu `listTemplatesFromMongoDB`; Basis für den späteren Wizard-Editor
 * (W-G) und die Flow-Auflösung der Kuratierung (W-B).
 */
export async function listFlowEntitiesFromMongoDB(libraryId: string): Promise<TemplateDocument[]> {
  return await TemplateRepository.findByLibraryIdAndKind(libraryId, 'wizard')
}

/**
 * Lädt ein Template aus MongoDB
 * 
 * @param templateId Template-ID
 * @param libraryId Library-ID
 * @param userEmail User-Email für Berechtigungsprüfung
 * @param isAdmin Optional: Ob User Admin ist
 * @returns Template-Dokument oder null
 */
export async function loadTemplateFromMongoDB(
  templateId: string,
  libraryId: string,
  userEmail: string,
  isAdmin?: boolean
): Promise<TemplateDocument | null> {
  return await TemplateRepository.findById(templateId, libraryId, userEmail, isAdmin)
}

/**
 * Stellt sicher, dass eine Vorlage die SYSTEM-gesetzten Pflichtfelder traegt:
 * die verbindlichen Basis-Felder (gemeinsamer Nenner, base-fields.ts) und die
 * TECHNISCHEN Pflichtfelder des deklarierten Inhaltstyps (z.B. targetLanguage).
 * INHALTLICHE Pflichtfelder (z.B. category bei climateAction) werden NICHT
 * injiziert — sie muessen redaktionell vorhanden sein und werden vom Gate
 * erzwungen. Idempotent: bereits vorhandene Felder bleiben unveraendert.
 */
export function ensureContractFields(metadata: TemplateMetadataSchema): TemplateMetadataSchema {
  const present = new Set(metadata.fields.map((f) => f.key))
  const toInject: string[] = []

  for (const key of BASE_REQUIRED_FIELDS) {
    if (!present.has(key)) toInject.push(key)
  }

  const viewType = (metadata.detailViewType ?? '').trim()
  if (isValidDetailViewType(viewType)) {
    for (const key of getRequiredFields(viewType)) {
      if (isTechnicalField(key) && !present.has(key) && !toInject.includes(key)) {
        toInject.push(key)
      }
    }
  }

  if (toInject.length === 0) return metadata

  const injected: TemplateMetadataField[] = toInject.map((key) => ({
    key,
    variable: key,
    description: describeField(key),
    rawValue: '',
  }))
  return { ...metadata, fields: [...metadata.fields, ...injected] }
}

/**
 * Reichert die Metadaten um die Contract-Felder an und ERZWINGT das
 * Integritaets-Gate (no-silent-fallbacks.mdc). Wirft `TemplateIntegrityError`
 * bei harten Fehlern (Aufrufer mappen das auf HTTP 422). Gibt die
 * angereicherten Metadaten zurueck.
 */
export function enforceTemplateContract(
  metadata: TemplateMetadataSchema,
  templateName: string,
): TemplateMetadataSchema {
  const enriched = ensureContractFields(metadata)
  const result = validateTemplateIntegrity({
    fieldKeys: enriched.fields.map((f) => f.key),
    detailViewType: enriched.detailViewType,
    templateName,
  })
  if (!result.ok) {
    throw new TemplateIntegrityError(result.errors, result.warnings)
  }
  return enriched
}

/**
 * Speichert ein Template in MongoDB.
 *
 * Erzwingt VOR dem Speichern den Konsistenz-Contract: Basis-/Technik-Felder
 * werden injiziert, anschliessend validiert (gueltiger detailViewType +
 * Pflichtfeld-Abdeckung). Bei Verstoss: TemplateIntegrityError (kein stilles
 * Speichern). Greift sowohl fuer POST /api/templates als auch fuer den Import.
 *
 * @param template Template-Dokument (ohne _id, createdAt, updatedAt, version)
 * @returns Erstelltes Template-Dokument
 */
export async function saveTemplateToMongoDB(
  template: Omit<TemplateDocument, '_id' | 'createdAt' | 'updatedAt' | 'version'>
): Promise<TemplateDocument> {
  const metadata = enforceTemplateContract(template.metadata, template.name)
  return await TemplateRepository.create({ ...template, metadata })
}

/**
 * Aktualisiert ein Template in MongoDB
 * 
 * @param templateId Template-ID
 * @param libraryId Library-ID
 * @param updates Teilweise Updates
 * @param userEmail User-Email für Berechtigungsprüfung
 * @param isAdmin Optional: Ob User Admin ist
 * @returns Aktualisiertes Template oder null
 */
export async function updateTemplateInMongoDB(
  templateId: string,
  libraryId: string,
  updates: Partial<Omit<TemplateDocument, '_id' | 'createdAt' | 'version'>>,
  userEmail: string,
  isAdmin?: boolean
): Promise<TemplateDocument | null> {
  // Grandfathering: Der Contract wird nur erzwungen, wenn die Metadaten
  // tatsaechlich geaendert werden. Reine systemprompt-/Body-/creation-Updates
  // an Altbestand bleiben moeglich.
  const nextUpdates = updates.metadata
    ? { ...updates, metadata: enforceTemplateContract(updates.metadata, String(templateId)) }
    : updates
  return await TemplateRepository.update(templateId, libraryId, nextUpdates, userEmail, isAdmin)
}

/**
 * Löscht ein Template aus MongoDB
 * 
 * @param templateId Template-ID
 * @param libraryId Library-ID
 * @param userEmail User-Email für Berechtigungsprüfung
 * @param isAdmin Optional: Ob User Admin ist
 * @returns true wenn gelöscht
 */
export async function deleteTemplateFromMongoDB(
  templateId: string,
  libraryId: string,
  userEmail: string,
  isAdmin?: boolean
): Promise<boolean> {
  return await TemplateRepository.delete(templateId, libraryId, userEmail, isAdmin)
}

/**
 * Serialisiert ein Template-Dokument zu Markdown/YAML-Format
 * 
 * Konvertiert ein TemplateDocument zurück in das Markdown-Format für:
 * - Export zu Storage
 * - Secretary Service Kompatibilität
 * 
 * WICHTIG für Secretary Service (includeCreation=false):
 * Das Antwortschema wird AUTOMATISCH aus den Metadaten-Feldern generiert und
 * an den Systemprompt angehängt. Ein manuell geschriebenes Schema im Original-
 * Systemprompt wird dabei entfernt, um Inkonsistenzen zu vermeiden.
 * 
 * @param template Template-Dokument
 * @param includeCreation Ob creation-Block enthalten sein soll (false für Secretary Service)
 * @returns Markdown-String
 */
export function serializeTemplateToMarkdown(
  template: TemplateDocument,
  includeCreation: boolean = true
): string {
  // 1. Frontmatter aus metadata.fields generieren
  const frontmatterLines: string[] = []
  for (const field of template.metadata.fields) {
    // Verwende rawValue wenn vorhanden, sonst generiere aus variable und description
    if (field.rawValue) {
      frontmatterLines.push(`${field.key}: ${field.rawValue}`)
    } else {
      frontmatterLines.push(`${field.key}: {{${field.variable}|${field.description}}}`)
    }
  }
  
  // 1.5. detailViewType hinzufügen (falls gesetzt UND nicht schon als regulaeres
  // Frontmatter-Feld vorhanden). Hintergrund: parseFrontmatterFields nimmt jede
  // Zeile als generisches field auf, also auch `detailViewType: divaTexture` —
  // ohne diesen Doppel-Check wuerden zwei identische YAML-Zeilen geschrieben
  // (YAML-Duplikat-Key, vom LLM/Frontmatter-Parser unschoen interpretiert).
  if (template.metadata.detailViewType) {
    const alreadyInFields = template.metadata.fields.some((f) => f.key === 'detailViewType')
    if (!alreadyInFields) {
      frontmatterLines.push(`detailViewType: ${template.metadata.detailViewType}`)
    }
  }
  
  let frontmatter = `---\n${frontmatterLines.join('\n')}\n---`
  
  // 2. creation-Block hinzufügen (falls gewünscht und vorhanden)
  if (includeCreation && template.creation) {
    frontmatter = injectCreationIntoFrontmatter(frontmatter, template.creation)
  } else if (!includeCreation) {
    // Entferne creation-Block explizit (für Secretary Service)
    frontmatter = injectCreationIntoFrontmatter(frontmatter, null)
  }
  
  // 3. Markdown-Body anhängen (kann leer sein)
  const bodyPart = template.markdownBody || ''
  
  // 4. Systemprompt-Block anhängen
  // Für Secretary Service (includeCreation=false): Antwortschema automatisch generieren
  let systemPromptPart = ''
  if (template.systemprompt) {
    if (!includeCreation && template.metadata.fields.length > 0) {
      // Secretary Service Modus: Schema automatisch generieren und anhängen
      // Das entfernt manuell geschriebene Schemas und ersetzt sie durch das generierte
      const enhancedSystemprompt = appendGeneratedResponseSchema(
        template.systemprompt,
        template.metadata.fields
      )
      systemPromptPart = `\n\n--- systemprompt\n${enhancedSystemprompt}`
    } else {
      // Export-Modus: Original-Systemprompt beibehalten
      systemPromptPart = `\n\n--- systemprompt\n${template.systemprompt}`
    }
  }
  
  return `${frontmatter}\n\n${bodyPart}${systemPromptPart}`
}

/**
 * Deserialisiert ein Template aus Markdown/YAML zu TemplateDocument
 * 
 * Konvertiert ein Markdown-Template in ein TemplateDocument für MongoDB-Storage.
 * 
 * @param content Markdown-Content
 * @param name Template-Name
 * @param libraryId Library-ID
 * @param userEmail User-Email
 * @returns Template-Dokument
 */
export function deserializeTemplateFromMarkdown(
  content: string,
  name: string,
  libraryId: string,
  userEmail: string
): TemplateDocument {
  // Nutzt bestehenden parseTemplate()
  const { template, errors } = parseTemplate(content, name)
  
  if (errors.length > 0) {
    console.warn('[deserializeTemplateFromMarkdown] Parsing-Fehler:', errors)
  }
  
  const now = new Date()
  
  // Generiere kombinierte _id aus libraryId und name (konsistent mit TemplateRepository)
  const templateId = `${libraryId}:${template.name}`
  
  return {
    _id: templateId, // Kombiniere libraryId und name für eindeutige _id
    name: template.name,
    libraryId,
    user: userEmail,
    metadata: template.metadata,
    systemprompt: template.systemprompt,
    markdownBody: template.markdownBody,
    creation: template.creation,
    createdAt: now,
    updatedAt: now,
    version: 1,
  }
}









