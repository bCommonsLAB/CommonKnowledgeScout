/**
 * Bilder einer internen Datei beim Extrahieren (E16, Welle F2).
 *
 * Bei `freigabe: intern` geht beim Extrahieren nichts in die oeffentliche
 * Medienablage. Die Bilder liegen schon im Twin-Ordner der Quelle: Seit
 * ADR 0015 schreibt jede Library ihre Twins als Dateien (`persistToFilesystem`),
 * und die Bild-Phase der Extraktion legt Bilder und Seitenbilder dort ab
 * (`external-jobs/images.ts`). Das ist der interne Ort — die Datei ist die
 * Wahrheit. Statt hochzuladen registriert KnowledgeScout die Bilder als
 * Fragmente mit Datei-Kennung (`fileId`) und ohne Adresse (`url`); im Text des
 * Transkripts stehen relative Pfade `_Quelle.pdf/img-0.jpeg`.
 *
 * Gibt es keinen internen Ort (kein Speicher-Provider, nur ZIP-Archive fuer den
 * Direkt-Upload), werden die Bilder NICHT abgelegt; der Aufrufer schreibt das
 * ins Protokoll (`media-persistence-service.ts`), nie still.
 */

import type { StorageItem, StorageProvider } from '@/lib/storage/types'
import type { BinaryFragment } from '@/lib/shadow-twin/store/shadow-twin-store'
import { findShadowTwinImageFromAnchorContext, generateShadowTwinFolderName } from '@/lib/storage/shadow-twin'

/** Ein Bild einer internen Datei im Twin-Ordner. */
export interface InternesBild {
  /** Pfad, wie er im Markdown steht (z. B. `img-0.jpeg`). */
  pfadImText: string
  /** Dateiname im Twin-Ordner. */
  name: string
  /** Datei-Kennung im Speicher der Library. */
  fileId: string
  mimeType?: string
  size?: number
}

/** Relative Bildpfade (keine Adresse, kein data:, keine App-Route). */
const MD_BILD = /!\[([^\]]*)\]\((?!https?:\/\/|data:|\/api\/)([^)\s]+)\)/g
const HTML_BILD = /<img\s+([^>]*?)src=["'](?!https?:\/\/|data:|\/api\/)([^"']+)["']([^>]*)>/gi

/**
 * Relativer Pfad im Ordner der Library: Shadow-Twin-Ordner der Quelle +
 * Bilddateiname (Slashes `/`). Enthaelt `originalPath` den Ordner schon, wird
 * nicht doppelt vorangestellt.
 */
export function vaultRelativeShadowTwinImagePath(sourceFileName: string, originalPath: string): string {
  const twinNorm = generateShadowTwinFolderName(sourceFileName).replace(/\\/g, '/')
  const norm = originalPath.replace(/\\/g, '/').replace(/^\.\//, '').trim()
  const base = norm.split('/').pop() || norm
  if (!base) return twinNorm
  if (norm === twinNorm || norm.startsWith(`${twinNorm}/`)) return norm
  return `${twinNorm}/${base}`
}

/** Alle relativen Bildpfade im Markdown, je Pfad einmal, in Reihenfolge des Auftretens. */
export function relativeBildpfade(markdown: string): string[] {
  const pfade = new Set<string>()
  for (const m of markdown.matchAll(MD_BILD)) pfade.add(m[2])
  for (const m of markdown.matchAll(HTML_BILD)) pfade.add(m[2])
  return [...pfade]
}

/**
 * Sucht jedes relativ verwiesene Bild im Twin-Ordner der Quelle. Was fehlt,
 * steht in `fehler` (das Bild bleibt im Text, wird aber nicht registriert).
 */
export async function findeInterneBilder(args: {
  markdown: string
  provider: StorageProvider
  sourceItem: StorageItem
  shadowTwinFolderId?: string
}): Promise<{ bilder: InternesBild[]; fehler: Array<{ imagePath: string; error: string }> }> {
  const bilder: InternesBild[] = []
  const fehler: Array<{ imagePath: string; error: string }> = []
  for (const pfad of relativeBildpfade(args.markdown)) {
    if (pfad.split('/').includes('..')) {
      fehler.push({ imagePath: pfad, error: 'Pfad mit „..“ — nicht registriert' })
      continue
    }
    const item = await findShadowTwinImageFromAnchorContext(args.sourceItem, pfad, args.provider, args.shadowTwinFolderId)
    if (!item) {
      fehler.push({ imagePath: pfad, error: 'Bild nicht im Twin-Ordner gefunden (interne Datei: kein Hochladen)' })
      continue
    }
    bilder.push({
      pfadImText: pfad,
      name: item.metadata.name,
      fileId: item.id,
      mimeType: item.metadata.mimeType || undefined,
      size: item.metadata.size,
    })
  }
  return { bilder, fehler }
}

/**
 * Schreibt die Pfade gefundener Bilder im Text auf `_Quelle.pdf/<name>` um
 * (nur in Bild-Syntax, nie im uebrigen Text). Andere Pfade bleiben.
 */
export function schreibeInterneBildpfade(markdown: string, bilder: readonly InternesBild[], sourceName: string): string {
  const ziel = new Map(bilder.map((b) => [b.pfadImText, vaultRelativeShadowTwinImagePath(sourceName, b.name)]))
  return markdown
    .replace(MD_BILD, (ganz, alt: string, pfad: string) => (ziel.has(pfad) ? `![${alt}](${ziel.get(pfad)})` : ganz))
    .replace(HTML_BILD, (ganz, vor: string, pfad: string, nach: string) =>
      ziel.has(pfad) ? `<img ${vor}src="${ziel.get(pfad)}"${nach}>` : ganz,
    )
}

/** Fragmente ohne Adresse, nur mit Datei-Kennung; je Dateiname einmal. */
export function alsInterneFragmente(bilder: readonly InternesBild[], jetzt: string = new Date().toISOString()): BinaryFragment[] {
  const jeName = new Map<string, BinaryFragment>()
  for (const b of bilder) {
    if (jeName.has(b.name)) continue
    jeName.set(b.name, { name: b.name, fileId: b.fileId, kind: 'image', mimeType: b.mimeType, size: b.size, createdAt: jetzt })
  }
  return [...jeName.values()]
}
