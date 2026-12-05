/**
 * @fileoverview Laedt eine Vorlage so, wie die Pipeline sie an den Secretary schickt (Test A).
 *
 * @description
 * Gleiche Schritte wie `pickTemplate` (external-jobs/template-files.ts) und
 * `phase-template.ts`: Standard-Vorlage aus dem Code oder Vorlage aus MongoDB
 * (auch ueber den Namen), serialisiert ohne creation-Block, dann Facetten-
 * Platzhalter gebunden (`bindeFacettenAnVorlage`). Nicht nachgebildet: der
 * Lauf-Parameter „Slides als Tabelle" (ohne Angabe bleibt die Vorlage gleich)
 * und ein Korrekturhinweis je Dokument.
 */

import { loadTemplateFromMongoDB, listTemplatesFromMongoDB, serializeTemplateToMarkdown } from '@/lib/templates/template-service-mongodb'
import { isBuiltinDefaultTemplateName, resolveBuiltinDefaultTemplateByName, toBuiltinTemplateDocument } from '@/lib/templates/default-templates'
import { bindeFacettenAnVorlage } from '@/lib/external-jobs/facetten-bindung-job'

export async function ladeVorlageFuerModell(name: string, libraryId: string, userEmail: string): Promise<{ name: string; inhalt: string }> {
  let inhalt: string | undefined
  let echterName = name
  if (isBuiltinDefaultTemplateName(name)) {
    const builtin = resolveBuiltinDefaultTemplateByName(name)
    if (!builtin) throw new Error(`Standard-Vorlage „${name}" ist nicht registriert`)
    inhalt = serializeTemplateToMarkdown(toBuiltinTemplateDocument(builtin, libraryId), false)
    echterName = builtin.name
  } else {
    let vorlage = await loadTemplateFromMongoDB(name, libraryId, userEmail, false)
    if (!vorlage) {
      const alle = await listTemplatesFromMongoDB(libraryId, userEmail, false)
      vorlage = alle.find((t) => t.name.toLowerCase() === name.toLowerCase()) ?? null
      if (!vorlage) throw new Error(`Vorlage „${name}" nicht gefunden. Vorhanden: ${alle.map((t) => t.name).join(', ') || 'keine'}`)
    }
    inhalt = serializeTemplateToMarkdown(vorlage, false)
    echterName = vorlage.name
  }
  const bindung = await bindeFacettenAnVorlage(inhalt, userEmail, libraryId)
  return { name: echterName, inhalt: bindung.content }
}
