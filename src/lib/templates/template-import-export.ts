/**
 * @fileoverview Template Import/Export Utilities
 * 
 * @description
 * Einzelne Vorlage zwischen Ordner und Datenbank bewegen (Import-/Export-Knopf).
 * ADR 0015: Die Datei `templates/<name>.md` ist die Wahrheit, MongoDB abgeleitet.
 * Der Abgleich ganzer Libraries liegt in `template-bestand.ts`.
 */

import type { TemplateServiceProvider } from './template-service'
import { ensureTemplatesFolderId } from './template-service'
import { deserializeTemplateFromMarkdown, saveTemplateToMongoDB, loadTemplateFromMongoDB } from './template-service-mongodb'
import { TemplateRepository } from '@/lib/repositories/template-repo'
import { exportiereVorlagen } from './template-bestand'
import type { VorlagenDateiProvider } from './template-datei'

/**
 * Importiert ein Template aus Storage nach MongoDB
 * 
 * @param provider Storage Provider
 * @param fileName Template-Dateiname (z.B. "Session_analyze_en.md")
 * @param libraryId Library-ID
 * @param userEmail User-Email
 * @returns Importiertes Template-Dokument
 * @throws Error wenn Template nicht gefunden oder bereits existiert
 */
export async function importTemplateFromStorage(
  provider: TemplateServiceProvider,
  fileName: string,
  libraryId: string,
  userEmail: string
): Promise<{ template: import('@/lib/templates/template-types').TemplateDocument; imported: boolean }> {
  // 1. Templates-Ordner finden
  const templatesFolderId = await ensureTemplatesFolderId(provider)
  
  // 2. Template-Datei finden
  const items = await provider.listItemsById(templatesFolderId)
  const templateFile = items.find(
    it => it.type === 'file' && 
    (it as { metadata?: { name?: string } }).metadata?.name === fileName
  )
  
  if (!templateFile) {
    throw new Error(`Template-Datei "${fileName}" nicht gefunden`)
  }
  
  // 3. Template-Content laden
  const { blob } = await provider.getBinary(templateFile.id)
  const content = await blob.text()
  
  // 4. Template-Name extrahieren (ohne .md)
  const templateName = fileName.replace(/\.md$/, '')
  
  // 5. Prüfe, ob Template bereits in MongoDB existiert
  const exists = await TemplateRepository.exists(templateName, libraryId)
  if (exists) {
    throw new Error(`Template "${templateName}" existiert bereits in MongoDB`)
  }
  
  // 6. Deserialisieren und in MongoDB speichern
  const templateDoc = deserializeTemplateFromMarkdown(content, templateName, libraryId, userEmail)
  const saved = await saveTemplateToMongoDB(templateDoc)
  
  return {
    template: saved,
    imported: true
  }
}

/**
 * Exportiert ein Template aus MongoDB als Datei `templates/<name>.md`.
 *
 * ADR 0015: Die Datei ist die Wahrheit. Der Export ist der Weg fuer den
 * Bestand, der nur in der Datenbank liegt. Eine Datei, die juenger ist als der
 * Datenbank-Eintrag, wird nicht ersetzt (kein stilles Ueberschreiben) — ausser
 * mit `ueberschreiben`.
 *
 * @throws Error wenn Template nicht gefunden oder die Datei nicht ersetzt werden darf
 */
export async function exportTemplateToStorage(
  provider: VorlagenDateiProvider,
  templateId: string,
  libraryId: string,
  userEmail: string,
  isAdmin?: boolean,
  ueberschreiben?: boolean,
): Promise<{ template: import('@/lib/templates/template-types').TemplateDocument; exported: boolean }> {
  const template = await loadTemplateFromMongoDB(templateId, libraryId, userEmail, isAdmin)
  if (!template) {
    throw new Error(`Template "${templateId}" nicht gefunden`)
  }
  const [zeile] = await exportiereVorlagen({ provider, libraryId, userEmail, namen: [template.name], ueberschreiben })
  if (!zeile) throw new Error(`Template "${template.name}" ist keine Schema-Vorlage — Flow-Entitaeten haben kein Dateiformat`)
  if (zeile.aktion === 'fehler' || zeile.aktion === 'uebersprungen') {
    throw new Error(`Template "${template.name}" nicht exportiert (${zeile.stand}): ${zeile.grund ?? 'ohne Angabe'}`)
  }
  return { template, exported: zeile.aktion === 'geschrieben' }
}

/**
 * Listet alle verfügbaren Templates im Storage auf
 * 
 * @param provider Storage Provider
 * @returns Array von Template-Dateinamen
 */
export async function listTemplatesInStorage(provider: TemplateServiceProvider): Promise<string[]> {
  try {
    const templatesFolderId = await ensureTemplatesFolderId(provider)
    const items = await provider.listItemsById(templatesFolderId)
    return items
      .filter(it => it.type === 'file' && (it as { metadata?: { name?: string } }).metadata?.name?.endsWith('.md'))
      .map(it => ((it as { metadata?: { name?: string } }).metadata?.name || ''))
      .filter(name => name.length > 0)
  } catch (err) {
    // Bewusster Fallback auf leere Liste: UI-Pfad fuer Import-Dialog
    // soll auch dann funktionieren, wenn Storage gerade nicht
    // erreichbar ist. Wir loggen explizit (no-silent-fallbacks.mdc).
    console.warn(
      '[templates/import-export] listTemplatesInStorage fehlgeschlagen:',
      err,
    )
    return []
  }
}

