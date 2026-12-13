/**
 * @fileoverview Grundlage fuer `transformation_vorbereiten` und `transformation_vorlegen`.
 *
 * @description
 * Beide Werkzeuge brauchen dasselbe: die Quelle, ihr Transkript aus der
 * Datenbank und die Vorlage so, wie der Job sie spaeter prueft. Nicht
 * unterstuetzt — mit Klartext statt Ausweichen: Libraries, deren Auftraege
 * auf einem Geraet laufen, sowie Markdown-Quellen und Sammeldateien (dort
 * ist die Datei selbst der Text; `transformation_starten` verwenden).
 *
 * @module mcp
 */

import { ausfuehrungsOrt } from '@/lib/external-jobs/ausfuehrungs-ort'
import { ladeGebundeneVorlage } from '@/lib/external-jobs/vorgelegt/vorlage-laden'
import { fingerabdruck } from '@/lib/external-jobs/vorgelegt/vorgelegte-antwort'
import { parseFrontmatter } from '@/lib/markdown/frontmatter'
import { ShadowTwinService } from '@/lib/shadow-twin/store/shadow-twin-service'
import type { StorageProvider } from '@/lib/storage/types'
import type { Library } from '@/types/library'
import { resolveSourceItem, standardTemplate, type ResolvedSource } from './tools-erschliessen-shared'
import { istMarkdownQuelle } from './transformation-markdown'

export interface VorlegeGrundlage {
  source: ResolvedSource
  transkript: string
  transkriptFingerabdruck: string
  vorlageName: string
  /** Vorlage wie fuer das Sprachmodell (Facetten eingesetzt). */
  vorlage: string
  /**
   * Korrekturhinweis des Anwenders (`customHint`) aus der vorhandenen
   * Transformation dieser Vorlage und Sprache; null: keiner. Der Job haengt
   * ihn fuer das Sprachmodell an die Vorlage — der Agent muss ihn ebenso beachten.
   */
  korrekturhinweis: string | null
}

export async function ladeVorlegeGrundlage(args: {
  library: Library
  libraryId: string
  userEmail: string
  provider: StorageProvider
  sourceId?: string
  quellPfad?: string
  vorlage?: string
  zielsprache?: string
}): Promise<VorlegeGrundlage> {
  const { library, libraryId, userEmail, provider } = args
  if ((await ausfuehrungsOrt(libraryId)).art === 'geraet') {
    throw new Error('Diese Library rechnet ihre Aufträge auf einem Gerät; eine vorgelegte Antwort nimmt bisher nur die Web-Instanz an. transformation_starten verwenden.')
  }
  const source = await resolveSourceItem(provider, args.sourceId, args.quellPfad)
  if (istMarkdownQuelle(source.name)) {
    throw new Error(`"${source.name}" ist eine Markdown-Quelle oder Sammeldatei; eine vorgelegte Antwort gibt es bisher nur für Quellen mit Transkript (PDF, Audio, Video, Office). transformation_starten verwenden.`)
  }
  const service = new ShadowTwinService({
    library, userEmail, sourceId: source.itemId, sourceName: source.name, parentId: source.parentId, provider,
  })
  const transkript = (await service.getMarkdown({ kind: 'transcript', targetLanguage: '' }))?.markdown ?? ''
  if (!transkript.trim()) throw new Error(`Kein Transkript für "${source.name}" — zuerst quelle_erschliessen.`)
  const geladen = await ladeGebundeneVorlage(libraryId, userEmail, args.vorlage ?? standardTemplate(library))
  const vorhanden = await service.getMarkdown({ kind: 'transformation', targetLanguage: args.zielsprache ?? 'de', templateName: geladen.name })
  const hinweis = vorhanden?.markdown ? parseFrontmatter(vorhanden.markdown).meta.customHint : undefined
  return {
    source, transkript, transkriptFingerabdruck: fingerabdruck(transkript), vorlageName: geladen.name, vorlage: geladen.inhalt,
    korrekturhinweis: typeof hinweis === 'string' && hinweis.trim() ? hinweis.trim() : null,
  }
}
