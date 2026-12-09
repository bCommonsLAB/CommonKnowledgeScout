/**
 * Ingest einer internen Datei: Medien (E16, Welle F3).
 *
 * Bei `freigabe: intern` ersetzt dieser Schritt die drei Upload-Wege des
 * Ingest (Folienbilder, Cover/Anhaenge/Medienfelder/Textbilder, Original-PDF).
 * Publiziert werden nur Text, Metadaten und Vektoren; in die Medienablage geht
 * allein, was einzeln freigegeben ist (`freigegebene_bilder`) und in der
 * Lesersicht oder im Text vorkommt. Die Bilder liegen im Twin-Ordner der
 * Quelle (F2) und werden von dort gelesen.
 *
 * Was nicht geht (Bild nicht gefunden, Medienablage nicht eingerichtet), steht
 * in `fehler` — der Aufrufer schreibt es ins Job-Log; der Name bleibt stehen,
 * es entsteht keine Adresse.
 */

import 'server-only'
import type { StorageProvider } from '@/lib/storage/types'
import type { StorageConfig } from '@/types/library'
import { AzureStorageService, calculateImageHash } from '@/lib/services/azure-storage-service'
import { resolveMediaConfig } from '@/lib/media/create-media-store'
import { findShadowTwinImageFromAnchorContext } from '@/lib/storage/shadow-twin'
import type { MedienFreigabe } from '@/lib/freigabe/freigegebene-bilder'
import { bildnamenDerLesersicht, entferneAdressen, ersetzeFreigegebeneBilder } from '@/lib/freigabe/interne-veroeffentlichung'
import { bildAblageDerLibrary, bildAnWebInstanzLaden } from '@/lib/media/bild-ablage-der-library'

export interface InterneMedienErgebnis {
  docMeta: Record<string, unknown>
  markdown: string
  /** Hochgeladene, einzeln freigegebene Bilder (Dateiname → Adresse). */
  hochgeladen: Map<string, string>
  /** Freigegebene Bilder, die nicht veroeffentlicht werden konnten, mit Grund. */
  fehler: Array<{ name: string; grund: string }>
  /** Medienfelder, aus denen Adressen eines frueheren Laufs entfernt wurden. */
  entfernteAdressen: string[]
}

export async function publiziereInterneMedien(args: {
  medien: MedienFreigabe
  provider: StorageProvider | undefined
  shadowTwinFolderId: string | undefined
  libraryId: string
  fileId: string
  scope: 'books' | 'sessions'
  libraryConfig: StorageConfig | undefined
  docMeta: Record<string, unknown>
  markdown: string
}): Promise<InterneMedienErgebnis> {
  const bereinigt = entferneAdressen(args.docMeta)
  const ergebnis: InterneMedienErgebnis = {
    docMeta: bereinigt.docMeta,
    markdown: args.markdown,
    hochgeladen: new Map(),
    fehler: [],
    entfernteAdressen: bereinigt.felder,
  }
  const namen = bildnamenDerLesersicht(bereinigt.docMeta, args.markdown).filter((n) => args.medien.freigegebeneBilder.has(n))
  if (namen.length === 0) return ergebnis

  const ohne = (grund: string) => {
    for (const name of namen) ergebnis.fehler.push({ name, grund })
    return ergebnis
  }
  if (!args.provider) return ohne('kein Speicher-Provider im Ingest')
  // H4b-4: Auf dem Geraet (verbundene Library) gehen freigegebene Bilder in die Medienablage der Web-Instanz.
  const weiche = await bildAblageDerLibrary(args.libraryId)
  let laden: (inhalt: Buffer, endung: string, mimeType: string | undefined, name: string) => Promise<string>
  if (weiche.art === 'web-instanz') {
    const ort = weiche.ort
    laden = (inhalt, endung, mimeType, name) =>
      bildAnWebInstanzLaden(ort, { quelle: args.fileId, bereich: args.scope, endung, mimeType, inhalt, name })
  } else {
    const mediaConfig = resolveMediaConfig(args.libraryConfig)
    const ablage = new AzureStorageService(args.libraryConfig)
    if (!mediaConfig || !ablage.isConfigured()) return ohne('Medienablage nicht eingerichtet')
    laden = (inhalt, endung, mimeType) => ablage.uploadImageToScope(
      mediaConfig.containerName, args.libraryId, args.scope, args.fileId, calculateImageHash(inhalt), endung, inhalt, mimeType,
    )
  }
  const quelle = await args.provider.getItemById(args.fileId)
  if (!quelle) return ohne(`Quelle ${args.fileId} nicht gefunden`)

  for (const name of namen) {
    const item = await findShadowTwinImageFromAnchorContext(quelle, name, args.provider, args.shadowTwinFolderId)
    if (!item) {
      ergebnis.fehler.push({ name, grund: 'nicht im Twin-Ordner gefunden' })
      continue
    }
    const { blob, mimeType } = await args.provider.getBinary(item.id)
    const buffer = Buffer.from(await blob.arrayBuffer())
    const endung = (name.split('.').pop() || '').toLowerCase()
    if (!endung) {
      ergebnis.fehler.push({ name, grund: 'Dateiname ohne Endung' })
      continue
    }
    const adresse = await laden(buffer, endung, mimeType || undefined, name)
    ergebnis.hochgeladen.set(name, adresse)
  }
  const ersetzt = ersetzeFreigegebeneBilder(bereinigt.docMeta, args.markdown, ergebnis.hochgeladen)
  ergebnis.docMeta = ersetzt.docMeta
  ergebnis.markdown = ersetzt.markdown
  return ergebnis
}
