/**
 * Publizieren einer internen Datei (E16, Welle F3): reine Regeln.
 *
 * Bei `freigabe: intern` publiziert der Ingest nur Text, Metadaten und
 * Vektoren. In die oeffentliche Medienablage gehen weder Original noch
 * Anhaenge noch Folien-, Cover- oder Textbilder — nur einzeln freigegebene
 * Bilder (`freigegebene_bilder`). Deren Adressen ersetzt diese Datei in der
 * Lesersicht (`docMetaJson`) und im Text; alle anderen Medienfelder bleiben
 * Dateinamen bzw. relative Pfade, keine Adressen (media-lifecycle).
 */

import { bildDateiname } from '@/lib/freigabe/freigegebene-bilder'

/** Medienfelder der Lesersicht, die Bilder nennen (Text oder Liste von Texten). */
export const BILD_FELDER = ['coverImageUrl', 'galleryImageUrls', 'speakers_image_url', 'authors_image_url'] as const

/**
 * Felder, die bei „intern" nie Adressen tragen duerfen: Original (`url`),
 * Anhaenge und Vorschaubild. Stehen dort aus einem frueheren oeffentlichen Lauf
 * Adressen, ist das ein Wechsel der Freigabe (Welle F4).
 *
 * Welle Q2 (O-Q6, Owner 20.12.2026): auch der Link zum Original (`original_url`)
 * und zur Fundstelle (`source_url`). Eine fremde Adresse kann ein interner
 * Freigabe-Link sein; „intern" bleibt deshalb streng. Lockern erst bei einem
 * echten Fall.
 */
export const NIE_BEI_INTERN = ['url', 'attachments_url', 'coverThumbnailUrl', 'original_url', 'source_url'] as const

/** Alle Bildnamen, die die Lesersicht und der Text verwenden (ohne Ordner, je Name einmal). */
export function bildnamenDerLesersicht(docMeta: Record<string, unknown>, markdown: string): string[] {
  const namen = new Set<string>()
  const nimm = (v: unknown) => {
    if (typeof v === 'string' && v.trim() && !/^https?:\/\//.test(v)) namen.add(bildDateiname(v))
  }
  for (const feld of BILD_FELDER) {
    const wert = docMeta[feld]
    if (Array.isArray(wert)) wert.forEach(nimm)
    else nimm(wert)
  }
  const slides = docMeta.slides
  if (Array.isArray(slides)) {
    for (const s of slides) if (s && typeof s === 'object') nimm((s as { image_url?: unknown }).image_url)
  }
  for (const m of markdown.matchAll(MD_BILD)) nimm(m[2])
  for (const m of markdown.matchAll(HTML_BILD)) nimm(m[2])
  return [...namen]
}

const MD_BILD = /!\[([^\]]*)\]\((?!https?:\/\/|data:)([^)\s]+)\)/g
const HTML_BILD = /<img\s+([^>]*?)src=["'](?!https?:\/\/|data:)([^"']+)["']([^>]*)>/gi

/** Adresse fuer einen Wert, wenn sein Dateiname freigegeben und hochgeladen ist. */
function adresseFuer(wert: unknown, adressen: ReadonlyMap<string, string>): string | undefined {
  if (typeof wert !== 'string' || /^https?:\/\//.test(wert)) return undefined
  return adressen.get(bildDateiname(wert))
}

/**
 * Ersetzt in `docMeta` (Kopie) und im Text die Namen freigegebener Bilder
 * durch ihre Adressen. Liefert die neue Lesersicht, den neuen Text und die
 * Zahl der Ersetzungen. Andere Werte bleiben unveraendert.
 */
export function ersetzeFreigegebeneBilder(
  docMeta: Record<string, unknown>,
  markdown: string,
  adressen: ReadonlyMap<string, string>,
): { docMeta: Record<string, unknown>; markdown: string; ersetzt: number } {
  let ersetzt = 0
  const ersetze = (wert: unknown): unknown => {
    const adresse = adresseFuer(wert, adressen)
    if (adresse === undefined) return wert
    ersetzt++
    return adresse
  }
  const neu: Record<string, unknown> = { ...docMeta }
  for (const feld of BILD_FELDER) {
    const wert = neu[feld]
    if (wert === undefined) continue
    neu[feld] = Array.isArray(wert) ? wert.map(ersetze) : ersetze(wert)
  }
  if (Array.isArray(neu.slides)) {
    neu.slides = neu.slides.map((s) => {
      if (!s || typeof s !== 'object') return s
      const bild = (s as { image_url?: unknown }).image_url
      const adresse = ersetze(bild)
      return adresse === bild ? s : { ...(s as Record<string, unknown>), image_url: adresse }
    })
  }
  const text = markdown
    .replace(MD_BILD, (ganz, alt: string, pfad: string) => {
      const adresse = adresseFuer(pfad, adressen)
      if (adresse === undefined) return ganz
      ersetzt++
      return `![${alt}](${adresse})`
    })
    .replace(HTML_BILD, (ganz, vor: string, pfad: string, nach: string) => {
      const adresse = adresseFuer(pfad, adressen)
      if (adresse === undefined) return ganz
      ersetzt++
      return `<img ${vor}src="${adresse}"${nach}>`
    })
  return { docMeta: neu, markdown: text, ersetzt }
}

/**
 * Entfernt aus der Lesersicht (Kopie) jede Adresse in Medienfeldern — fuer
 * „intern" VOR dem Einsetzen der freigegebenen Bilder. Adressen dort stammen
 * aus einem frueheren oeffentlichen Lauf oder von Hand; sie gehoeren nicht in
 * die Lesersicht einer internen Datei. Der Ingest nennt die Felder im Log.
 * Die Dateien in der Medienablage bleiben liegen; sie loescht Welle F4.
 */
export function entferneAdressen(docMeta: Record<string, unknown>): { docMeta: Record<string, unknown>; felder: string[] } {
  const istAdresse = (w: unknown) => typeof w === 'string' && /^https?:\/\//.test(w)
  const neu: Record<string, unknown> = { ...docMeta }
  const felder: string[] = []
  for (const feld of [...NIE_BEI_INTERN, ...BILD_FELDER]) {
    const wert = neu[feld]
    if (Array.isArray(wert) ? wert.some(istAdresse) : istAdresse(wert)) {
      delete neu[feld]
      felder.push(feld)
    }
  }
  if (Array.isArray(neu.slides) && neu.slides.some((s) => s && typeof s === 'object' && istAdresse((s as { image_url?: unknown }).image_url))) {
    neu.slides = neu.slides.map((s) => {
      if (!s || typeof s !== 'object' || !istAdresse((s as { image_url?: unknown }).image_url)) return s
      const { image_url: _weg, ...rest } = s as Record<string, unknown>
      void _weg
      return rest
    })
    felder.push('slides.image_url')
  }
  return { docMeta: neu, felder }
}
