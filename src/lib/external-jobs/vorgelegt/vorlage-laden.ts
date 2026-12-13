/**
 * @fileoverview Vorlage so laden, wie die Template-Phase sie dem Sprachmodell gibt — ohne Job.
 *
 * @description
 * Fuer `transformation_vorbereiten` und `transformation_vorlegen`: Der Agent
 * soll gegen DIESELBE Vorlage antworten, die der Job spaeter prueft. Darum
 * dieselben Schritte wie in `pickTemplate` + Template-Phase: eingebaute
 * Standard-Vorlage oder Vorlage der Library (Name genau, sonst ohne
 * Gross-/Kleinschreibung), danach Facetten-Platzhalter und Feld-Bindungen
 * (`bindeFacettenAnVorlage`). Die Lauf-Option „Folien als Tabelle" kennt
 * dieser Weg nicht; die Vorlage bleibt darin unveraendert.
 *
 * @module external-jobs/vorgelegt
 */

import { listTemplatesFromMongoDB, loadTemplateFromMongoDB, serializeTemplateToMarkdown } from '@/lib/templates/template-service-mongodb'
import { isBuiltinDefaultTemplateName, resolveBuiltinDefaultTemplateByName, toBuiltinTemplateDocument } from '@/lib/templates/default-templates'
import { bindeFacettenAnVorlage } from '@/lib/external-jobs/facetten-bindung-job'

export interface GeladeneVorlage {
  name: string
  /** Vorlage mit eingesetzten Facetten, wie sie das Sprachmodell bekaeme. */
  inhalt: string
}

export async function ladeGebundeneVorlage(libraryId: string, userEmail: string, vorlagenName: string): Promise<GeladeneVorlage> {
  const gewuenscht = vorlagenName.trim()
  if (!gewuenscht) throw new Error('vorlage ist Pflicht')
  let name = gewuenscht
  let roh: string | null = null
  if (isBuiltinDefaultTemplateName(gewuenscht)) {
    const eingebaut = resolveBuiltinDefaultTemplateByName(gewuenscht)
    if (eingebaut) {
      name = eingebaut.name
      roh = serializeTemplateToMarkdown(toBuiltinTemplateDocument(eingebaut, libraryId), false)
    }
  }
  if (roh === null) {
    let vorlage = await loadTemplateFromMongoDB(gewuenscht, libraryId, userEmail, false)
    if (!vorlage) {
      const alle = await listTemplatesFromMongoDB(libraryId, userEmail, false)
      vorlage = alle.find((t) => t.name.toLowerCase() === gewuenscht.toLowerCase()) ?? null
      if (!vorlage) {
        throw new Error(`Vorlage "${gewuenscht}" nicht gefunden. Verfügbar: ${alle.map((t) => t.name).join(', ') || 'keine'}`)
      }
    }
    name = vorlage.name
    roh = serializeTemplateToMarkdown(vorlage, false)
  }
  const gebunden = await bindeFacettenAnVorlage(roh, userEmail, libraryId)
  return { name, inhalt: gebunden.content }
}
