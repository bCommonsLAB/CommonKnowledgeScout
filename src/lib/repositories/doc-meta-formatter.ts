import 'server-only'
import type { DocCardMeta } from '@ks/contracts'
import type { VectorDocument } from './vector-repo'
import { localizeDocMetaJson } from '@ks/module-explorer'
import type { DocTranslationsMeta } from '@ks/contracts'
import type { FavoriteVoter } from '@/types/source-user-state'

/**
 * Konvertiert speakers_image_url von verschiedenen Formaten zu string[]
 * Unterstützt: Array, JSON-String, einzelner String
 * 
 * @param value - Wert der konvertiert werden soll (kann Array, String oder undefined sein)
 * @returns Array von Strings oder undefined
 */
export function convertSpeakersImageUrl(value: unknown): string[] | undefined {
  // Direktes Array
  if (Array.isArray(value)) {
    const arr = (value as Array<unknown>).map(x => {
      if (typeof x === 'string' && x.trim().length > 0) return x.trim()
      return ''
    }).filter(Boolean)
    return arr.length > 0 ? arr : undefined
  }
  
  // String der wie ein Array aussieht: "['url1', 'url2']" oder '["url1", "url2"]'
  if (typeof value === 'string' && value.trim().length > 0) {
    const trimmed = value.trim()
    
    // Versuche JSON-Array zu parsen
    if ((trimmed.startsWith('[') && trimmed.endsWith(']')) || 
        (trimmed.startsWith("['") && trimmed.endsWith("']"))) {
      try {
        // Ersetze einfache Anführungszeichen durch doppelte für JSON.parse
        const jsonStr = trimmed.replace(/'/g, '"')
        const parsed = JSON.parse(jsonStr)
        if (Array.isArray(parsed)) {
          const arr = parsed.map(x => {
            if (typeof x === 'string' && x.trim().length > 0) return x.trim()
            return ''
          }).filter(Boolean)
          return arr.length > 0 ? arr : undefined
        }
      } catch {
        // Fehler beim Parsen, versuche manuell zu extrahieren
        const matches = trimmed.match(/(['"])((?:(?!\1).)*)\1/g)
        if (matches && matches.length > 0) {
          const arr = matches.map(m => m.slice(1, -1).trim()).filter(Boolean)
          return arr.length > 0 ? arr : undefined
        }
      }
    }
    
    // Einzelner String → als Array mit einem Element
    const singleStr = trimmed.length > 0 ? trimmed : undefined
    return singleStr ? [singleStr] : undefined
  }
  
  return undefined
}

/**
 * Interface für MongoDB-Dokumente, die zu DocCardMeta konvertiert werden können
 */
export interface MongoDocForConversion {
  fileId: string
  fileName?: string
  title?: string
  shortTitle?: string
  year?: number | string
  authors?: unknown
  speakers?: unknown
  speakers_image_url?: unknown
  track?: string
  date?: string
  region?: string
  docType?: string
  source?: string
  tags?: unknown
  topics?: unknown
  organisation?: string
  slug?: string
  coverImageUrl?: string
  coverThumbnailUrl?: string
  upsertedAt?: string
  docMetaJson?: unknown
  /**
   * Aus dem $lookup auf `source_user_states` (siehe vector-repo.ts).
   * Wird vom Galerie-Endpoint mitgeliefert; bei den meisten Aufrufern
   * (z.B. Detail-Pfad ueber `getByFileIds`) sind die Felder undefined.
   */
  favoriteCount?: number
  favoriteVoters?: FavoriteVoter[]
  isFavorite?: boolean
  /** Anzahl nicht-geloeschter Kommentare (vom Galerie-$lookup; member-only). */
  commentCount?: number
  /**
   * Roh-Rating aus dem `$addFields`-Stage in `findDocs(Grouped)`
   * (= co2 * durchsetzbarkeit / kosten). `null` = "Kosten unbekannt".
   * Bei Aufrufern ohne diesen Stage (z. B. Detail-Pfad) undefined.
   */
  rating?: number | null
}

/**
 * Konvertiert ein MongoDB-Dokument zu DocCardMeta-Format
 *
 * Diese Funktion wird verwendet, um Dokumente aus MongoDB (z.B. aus find-Queries)
 * in das Format zu konvertieren, das von der Gallery verwendet wird.
 *
 * Doc-Translations (Refactor):
 * - Wenn `options.locale` gesetzt ist, wird `docMetaJson` zuerst per
 *   `localizeDocMetaJson` mit den Galerie-/Detail-Sub-Maps der gewuenschten
 *   Locale (mit Fallback-Kette) ueberlagert.
 * - Filterwerte (`topics`, `tags`, `category`, ...) bleiben kanonisch — die
 *   uebersetzten Display-Labels werden separat als `topicsLabels`,
 *   `tagsLabels`, `categoryLabel` und `trackLabel` mitgegeben.
 *
 * @param doc - MongoDB-Dokument mit den erforderlichen Feldern
 * @param options.locale - Aktive UI-Locale (z.B. 'en', 'de')
 * @param options.fallbackLocale - Fallback-Locale aus `library.config.translations`
 * @returns DocCardMeta-Objekt für Gallery-Anzeige
 */
export function convertMongoDocToDocCardMeta(
  doc: MongoDocForConversion,
  options: { locale?: string; fallbackLocale?: string } = {},
): DocCardMeta {
  // Original docMetaJson fuer Label-Maps und Translations-Lookup behalten.
  const rawDocMeta =
    doc.docMetaJson && typeof doc.docMetaJson === 'object'
      ? (doc.docMetaJson as Record<string, unknown>)
      : undefined

  // Fuer alle Original-Felder verwenden wir das ueberlagerte docMetaJson.
  // Topic-Filterwerte (topics, tags, category) bleiben kanonisch erhalten,
  // weil `applyOverlay` `*Labels`-Maps ueberspringt — die Label-Maps werden
  // weiter unten separat extrahiert.
  const docMeta = options.locale
    ? localizeDocMetaJson(rawDocMeta, options.locale, options.fallbackLocale)
    : rawDocMeta
  
  // speakers_image_url: Priorität: Top-Level > docMetaJson.speakers_image_url
  const speakersImageUrlTopLevel = convertSpeakersImageUrl(doc.speakers_image_url)
  const speakersImageUrlDocMeta = docMeta ? convertSpeakersImageUrl(docMeta.speakers_image_url) : undefined
  const speakersImageUrl = speakersImageUrlTopLevel || speakersImageUrlDocMeta

  // Fuer uebersetzbare Textfelder (title/shortTitle/track) muss bei aktiver
  // Locale die docMetaJson-Variante (= ggf. uebersetzt) Vorrang vor dem
  // Top-Level-Feld (= Originalsprache) haben.
  const pickText = (key: string, top: string | undefined): string | undefined => {
    const localized = docMeta?.[key]
    if (options.locale && typeof localized === 'string' && localized.trim().length > 0) {
      return localized
    }
    return top || (typeof localized === 'string' ? localized : undefined)
  }

  return {
    id: `${doc.fileId}-meta`,
    fileId: doc.fileId,
    fileName: doc.fileName,
    title: pickText('title', doc.title),
    shortTitle: pickText('shortTitle', doc.shortTitle),
    authors: Array.isArray(doc.authors) ? doc.authors : undefined,
    speakers: Array.isArray(doc.speakers) 
      ? doc.speakers 
      : (Array.isArray(docMeta?.speakers) ? docMeta.speakers as string[] : undefined),
    speakers_image_url: speakersImageUrl || undefined,
    year: (typeof doc.year === 'number' || typeof doc.year === 'string') ? doc.year : undefined,
    track: pickText('track', doc.track),
    date: doc.date || (docMeta?.date as string | undefined),
    region: typeof doc.region === 'string' ? doc.region : undefined,
    upsertedAt: typeof doc.upsertedAt === 'string' ? doc.upsertedAt : undefined,
    // docType/detailViewType sind für die Detailansicht-Auswahl im Frontend wichtig.
    // - docType: kann top-level oder in docMetaJson vorhanden sein (Backwards-Compatibility)
    // - detailViewType: ist ein Frontmatter-Feld und liegt in docMetaJson
    docType: (typeof doc.docType === 'string' ? doc.docType : (docMeta?.docType as string | undefined)),
    detailViewType: (docMeta?.detailViewType as string | undefined),
    slug: doc.slug || (docMeta?.slug as string | undefined),
    coverImageUrl: doc.coverImageUrl || (docMeta?.coverImageUrl as string | undefined),
    // Thumbnail-URL für performante Galerie-Ansicht (320x320 WebP)
    coverThumbnailUrl: doc.coverThumbnailUrl || (docMeta?.coverThumbnailUrl as string | undefined),
    pages: (() => {
      const pagesValue = docMeta?.pages
      if (typeof pagesValue === 'number') return pagesValue
      if (typeof pagesValue === 'string') {
        const parsed = Number(pagesValue)
        return Number.isFinite(parsed) ? parsed : undefined
      }
      return undefined
    })(),
    // ClimateAction-spezifische Felder für Gallery-Teaser
    // category mit Fallback auf handlungsfeld für ältere Daten in der DB
    category: (docMeta?.category || docMeta?.handlungsfeld) as string | undefined,
    massnahme_nr: (docMeta?.massnahme_nr as string | undefined),
    lv_bewertung: (docMeta?.lv_bewertung as string | undefined),
    arbeitsgruppe: (docMeta?.arbeitsgruppe as string | undefined),
    vorschlag_quelle: (docMeta?.vorschlag_quelle as string | undefined),
    // Klimamaßnahmen-Bewertung (Zahlen + Begründungen aus docMetaJson)
    co2_einsparung_kt: typeof docMeta?.co2_einsparung_kt === 'number' ? docMeta.co2_einsparung_kt : undefined,
    co2_einsparung_kt_begruendung: typeof docMeta?.co2_einsparung_kt_begruendung === 'string' ? docMeta.co2_einsparung_kt_begruendung : undefined,
    durchsetzbarkeit: typeof docMeta?.durchsetzbarkeit === 'number' ? docMeta.durchsetzbarkeit : undefined,
    durchsetzbarkeit_begruendung: typeof docMeta?.durchsetzbarkeit_begruendung === 'string' ? docMeta.durchsetzbarkeit_begruendung : undefined,
    kosten_eur: typeof docMeta?.kosten_eur === 'number' ? docMeta.kosten_eur : undefined,
    kosten_eur_begruendung: typeof docMeta?.kosten_eur_begruendung === 'string' ? docMeta.kosten_eur_begruendung : undefined,
    score_wirkung: typeof docMeta?.score_wirkung === 'number' ? docMeta.score_wirkung : undefined,
    score_soziales: typeof docMeta?.score_soziales === 'number' ? docMeta.score_soziales : undefined,
    score_struktur: typeof docMeta?.score_struktur === 'number' ? docMeta.score_struktur : undefined,
    score_bewusstsein: typeof docMeta?.score_bewusstsein === 'number' ? docMeta.score_bewusstsein : undefined,
    perspektiven_begruendung: typeof docMeta?.perspektiven_begruendung === 'string' ? docMeta.perspektiven_begruendung : undefined,
    dominant_perspektive: typeof docMeta?.dominant_perspektive === 'string' ? docMeta.dominant_perspektive : undefined,
    bewertung_modell: typeof docMeta?.bewertung_modell === 'string' ? docMeta.bewertung_modell : undefined,
    bewertung_stand: typeof docMeta?.bewertung_stand === 'string' ? docMeta.bewertung_stand : undefined,
    // Persistierter Prioritäts-Indikator (beim Transform berechnet) – einzige Quelle.
    prioritaets_index: typeof docMeta?.prioritaets_index === 'number' ? docMeta.prioritaets_index : undefined,
    // website (E6): Position im dynamischen Landingpage-Menue.
    menu_order: typeof docMeta?.menu_order === 'number' ? docMeta.menu_order : undefined,
    // website (Phase C1): Menue-Bereich + Seiten-Rolle (dokumentgetriebene Navigation).
    menu_area: typeof docMeta?.menu_area === 'string' ? docMeta.menu_area : undefined,
    site_role: typeof docMeta?.site_role === 'string' ? docMeta.site_role : undefined,
    // Roh-Rating aus dem $addFields-Stage (null = "Kosten unbekannt")
    rating: typeof doc.rating === 'number' ? doc.rating : (doc.rating === null ? null : undefined),
    // Session/Event-spezifische Felder
    organisation: (typeof doc.organisation === 'string' ? doc.organisation : undefined)
      || (docMeta?.organisation as string | undefined),
    tags: Array.isArray(doc.tags) ? doc.tags.map(String) : (Array.isArray(docMeta?.tags) ? (docMeta.tags as unknown[]).map(String) : undefined),
    topics: Array.isArray(doc.topics) ? doc.topics.map(String) : (Array.isArray(docMeta?.topics) ? (docMeta.topics as unknown[]).map(String) : undefined),
    // Ingest-Herkunft (Performance: kein fileId-Dekodieren im Client nötig)
    sourcePath: typeof docMeta?.sourcePath === 'string' ? docMeta.sourcePath : undefined,
    sourceFileName: typeof docMeta?.sourceFileName === 'string' ? docMeta.sourceFileName : undefined,
    textur_code: typeof docMeta?.textur_code === 'string' ? docMeta.textur_code : undefined,
    // Diva-Texture-Pass-1-Felder (Stufe 3/4): Klasse + Typ + Konfidenz fuer Badges/Gruppierung.
    group_name: typeof docMeta?.group_name === 'string' ? docMeta.group_name : undefined,
    material_class: typeof docMeta?.material_class === 'string' ? docMeta.material_class : undefined,
    material_type: typeof docMeta?.material_type === 'string' ? docMeta.material_type : undefined,
    confidence_class: typeof docMeta?.confidence_class === 'number' ? docMeta.confidence_class : undefined,
    confidence_type: typeof docMeta?.confidence_type === 'number' ? docMeta.confidence_type : undefined,
    classification_locked: docMeta?.classification_locked === true ? true : undefined,
    classification_rejected: docMeta?.classification_rejected === true ? true : undefined,
    needs_visual_refresh: docMeta?.needs_visual_refresh === true ? true : undefined,
    // RefurbedDevice-spezifische Felder fuer vollflaechige Gallery-Karte
    modell: typeof docMeta?.modell === 'string' ? docMeta.modell : undefined,
    geraetetyp: typeof docMeta?.geraetetyp === 'string' ? docMeta.geraetetyp : undefined,
    prozessor: typeof docMeta?.prozessor === 'string' ? docMeta.prozessor : undefined,
    arbeitsspeicher: typeof docMeta?.arbeitsspeicher === 'string' ? docMeta.arbeitsspeicher : undefined,
    festplatte: typeof docMeta?.festplatte === 'string' ? docMeta.festplatte : undefined,
    grafik: typeof docMeta?.grafik === 'string' ? docMeta.grafik : undefined,
    gewicht: typeof docMeta?.gewicht === 'string' ? docMeta.gewicht : undefined,
    betriebssystem: typeof docMeta?.betriebssystem === 'string' ? docMeta.betriebssystem : undefined,
    // Stufe 4c: persistierte Aehnlichkeits-Nachbarn (Top-K) + Stand fuer den Graph.
    similarity_neighbors: parseSimilarityNeighbors(docMeta?.similarity_neighbors),
    similarity_stand: typeof docMeta?.similarity_stand === 'string' ? docMeta.similarity_stand : undefined,
    // ─── Doc-Translations: Publish-/Translation-Status ───────────────────
    ...buildPublicationFields(rawDocMeta),
    // ─── Doc-Translations: Display-Labels fuer Facetten ──────────────────
    // Filter-Werte (topics/tags/category) bleiben kanonisch (siehe oben);
    // nur die Anzeige wird via Label-Maps lokalisiert.
    ...buildLocalizedLabels(rawDocMeta, options.locale, options.fallbackLocale),
    // ─── Sterne-Aggregation aus dem $lookup ──────────────────────────────
    ...buildFavoriteFields(doc),
  }
}

/**
 * Parst die persistierten Aehnlichkeits-Nachbarn (Stufe 4c). Nur Eintraege
 * mit gueltiger fileId + numerischem weight; alles andere wird ausgelassen
 * (defensiv gegen Alt-/Teilstaende — kein Throw im Read-Pfad).
 */
function parseSimilarityNeighbors(
  raw: unknown,
): Array<{ fileId: string; weight: number }> | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: Array<{ fileId: string; weight: number }> = []
  for (const n of raw) {
    if (n && typeof n === 'object') {
      const fid = (n as Record<string, unknown>).fileId
      const w = (n as Record<string, unknown>).weight
      if (typeof fid === 'string' && fid.length > 0 && typeof w === 'number' && Number.isFinite(w)) {
        out.push({ fileId: fid, weight: w })
      }
    }
  }
  return out.length > 0 ? out : undefined
}

/**
 * Liest die per `$lookup` angereicherten Sterne-Felder aus dem MongoDB-
 * Dokument. Wird vom Galerie-Endpoint genutzt; bei Aufrufern ohne Lookup
 * bleibt das Ergebnis leer und die UI faellt auf 0/undefined zurueck.
 */
function buildFavoriteFields(
  doc: MongoDocForConversion,
): Partial<Pick<DocCardMeta, 'favoriteCount' | 'favoriteVoters' | 'isFavorite' | 'commentCount'>> {
  const out: Partial<Pick<DocCardMeta, 'favoriteCount' | 'favoriteVoters' | 'isFavorite' | 'commentCount'>> = {}
  if (typeof doc.favoriteCount === 'number') out.favoriteCount = doc.favoriteCount
  if (typeof doc.commentCount === 'number') out.commentCount = doc.commentCount
  if (Array.isArray(doc.favoriteVoters)) {
    const voters: FavoriteVoter[] = []
    for (const v of doc.favoriteVoters) {
      if (
        v &&
        typeof v === 'object' &&
        typeof (v as FavoriteVoter).email === 'string' &&
        typeof (v as FavoriteVoter).name === 'string'
      ) {
        voters.push({ email: (v as FavoriteVoter).email, name: (v as FavoriteVoter).name })
      }
    }
    out.favoriteVoters = voters
  }
  if (typeof doc.isFavorite === 'boolean') out.isFavorite = doc.isFavorite
  return out
}

/**
 * Liest Publikations- und Translation-Status aus `docMetaJson.publication` /
 * `docMetaJson.translationStatus` fuer die Tabellenansicht.
 */
function buildPublicationFields(
  rawDocMeta: Record<string, unknown> | undefined,
): Partial<Pick<DocCardMeta, 'publicationStatus' | 'publishedAt' | 'translationStatus'>> {
  if (!rawDocMeta) return {}
  const out: Partial<Pick<DocCardMeta, 'publicationStatus' | 'publishedAt' | 'translationStatus'>> = {}
  const pub = rawDocMeta.publication as Record<string, unknown> | undefined
  if (pub) {
    if (pub.status === 'draft' || pub.status === 'published') out.publicationStatus = pub.status
    if (typeof pub.publishedAt === 'string') out.publishedAt = pub.publishedAt
  }
  const ts = rawDocMeta.translationStatus
  if (ts && typeof ts === 'object' && !Array.isArray(ts)) {
    // Whitelist-Filter: nur erwartete Status-Werte uebernehmen.
    const filtered: Record<string, 'pending' | 'done' | 'failed'> = {}
    for (const [loc, val] of Object.entries(ts as Record<string, unknown>)) {
      if (val === 'pending' || val === 'done' || val === 'failed') filtered[loc] = val
    }
    if (Object.keys(filtered).length > 0) out.translationStatus = filtered
  }
  return out
}

/**
 * Liest die Display-Label-Maps aus `docMetaJson.translations.gallery` und
 * baut die optionalen `*Labels`-Felder von DocCardMeta zusammen.
 *
 * Reihenfolge: Fallback-Locale wird zuerst eingespielt, gewuenschte Locale
 * ueberschreibt anschliessend.
 */
function buildLocalizedLabels(
  rawDocMeta: Record<string, unknown> | undefined,
  locale: string | undefined,
  fallbackLocale: string | undefined,
): Partial<Pick<DocCardMeta, 'topicsLabels' | 'tagsLabels' | 'categoryLabel' | 'trackLabel'>> {
  if (!rawDocMeta || !locale) return {}
  const translations = (rawDocMeta as { translations?: DocTranslationsMeta }).translations
  if (!translations?.gallery) return {}
  const gallery = translations.gallery as Record<string, Record<string, unknown>>
  const fb = fallbackLocale && fallbackLocale !== locale ? gallery[fallbackLocale] : undefined
  const cur = gallery[locale]
  if (!fb && !cur) return {}

  const merge = (key: string): Record<string, string> | undefined => {
    const fromFb = (fb?.[key] as Record<string, string> | undefined) || undefined
    const fromCur = (cur?.[key] as Record<string, string> | undefined) || undefined
    if (!fromFb && !fromCur) return undefined
    return { ...(fromFb || {}), ...(fromCur || {}) }
  }
  const pickStr = (key: string): string | undefined => {
    const v = (cur?.[key] as string | undefined) || (fb?.[key] as string | undefined)
    return typeof v === 'string' && v.trim().length > 0 ? v : undefined
  }
  const out: Partial<Pick<DocCardMeta, 'topicsLabels' | 'tagsLabels' | 'categoryLabel' | 'trackLabel'>> = {}
  const topicsLabels = merge('topicsLabels')
  if (topicsLabels) out.topicsLabels = topicsLabels
  const tagsLabels = merge('tagsLabels')
  if (tagsLabels) out.tagsLabels = tagsLabels
  const categoryLabel = pickStr('categoryLabel')
  if (categoryLabel) out.categoryLabel = categoryLabel
  const trackLabel = pickStr('trackLabel')
  if (trackLabel) out.trackLabel = trackLabel
  return out
}

/**
 * Konvertiert ein VectorDocument zu DocCardMeta-Format
 * 
 * Diese Funktion wird verwendet, wenn bereits ein VectorDocument vorhanden ist
 * (z.B. aus getByFileIds).
 * 
 * @param doc - VectorDocument aus dem Repository
 * @returns DocCardMeta-Objekt für Gallery-Anzeige
 */
export function convertVectorDocumentToDocCardMeta(
  doc: VectorDocument,
  options: { locale?: string; fallbackLocale?: string } = {},
): DocCardMeta {
  return convertMongoDocToDocCardMeta(doc, options)
}

