/**
 * @fileoverview Abgeholte Teile eines Secretary-Auftrags als Rueckruf fuer die eigene Rueckruf-Route (Welle H4b-2).
 *
 * PDF und Office laufen beim Secretary als Auftrag. Das Geraet holt mit dem
 * Abholschluessel ab (`secretary-auftrag-abholen.ts`): den Status mit dem
 * ganzen Auftrag (`daten`) und jeden Teil aus `abholung.teile` einmal. Danach
 * loescht der Secretary alles. Die Rueckruf-Route kennt fuer Archive heute
 * Download-Adressen (`pages_archive_url`, `mistral_ocr_raw_url`,
 * `mistral_ocr_images_url`, `images_archive_url`) und laedt sie mit dem
 * Dienst-Schluessel nach. Das ginge hier nicht: kein Schluessel, und die
 * Dateien sind schon weg. Darum gehen die Teile als eingebettete Daten mit,
 * in Feldern, die die Route schon annimmt (`pages_archive_data`,
 * `images_archive_data`, `mistral_ocr_raw`). Adressen kommen nicht in den
 * Rueckruf.
 *
 * Pfade nach `docs/tickets-web-instanz.md` (Secretary, T1, §4); die Zuordnung
 * folgt dem SSE-Endereignis des Secretary (`_build_completed_data_pdf`):
 * - `/api/pdf/jobs/<id>/mistral-ocr-raw` → `mistral_ocr_raw` (JSON)
 * - `/api/pdf/jobs/<id>/download-pages-archive` → `pages_archive_data`
 * - `/api/pdf/jobs/<id>/mistral-ocr-images` → `images_archive_data`
 *   (Dateiname `mistral_ocr_images.zip`)
 * - `/api/jobs/<id>/download-archive` → `images_archive_data`, nur ohne
 *   Mistral-Bilder (der Strom nennt es bei Mistral nicht); sonst ungenutzt
 * - `/api/office/jobs/<id>/markdown` → ungenutzt; der Text steht im Auftrag
 * Text und Metadaten kommen aus `results.structured_data.data` (PDF und
 * Office gleich). Ein unbekannter Pfad, ein Pfad eines anderen Auftrags oder
 * fehlender Text wirft laut. Ungenutzte Teile stehen im Ergebnis fuer den Trace.
 */
import type { AbgeholterTeil, AbholErgebnis } from './secretary-auftrag-abholen'

export interface TeileRueckruf {
  body: { phase: 'completed'; data: Record<string, unknown> }
  /** Feld je genutztem Pfad. */
  genutzt: Array<{ pfad: string; feld: string; bytes: number }>
  ungenutzt: Array<{ pfad: string; grund: string }>
}

type Art = 'ocr-roh' | 'seiten' | 'ocr-bilder' | 'archiv' | 'markdown'

const MUSTER: Array<[Art, RegExp]> = [
  ['ocr-roh', /^\/api\/pdf\/jobs\/([A-Za-z0-9_-]+)\/mistral-ocr-raw$/],
  ['seiten', /^\/api\/pdf\/jobs\/([A-Za-z0-9_-]+)\/download-pages-archive$/],
  ['ocr-bilder', /^\/api\/pdf\/jobs\/([A-Za-z0-9_-]+)\/mistral-ocr-images$/],
  ['archiv', /^\/api\/jobs\/([A-Za-z0-9_-]+)\/download-archive$/],
  ['markdown', /^\/api\/office\/jobs\/([A-Za-z0-9_-]+)\/markdown$/],
]

function artDes(pfad: string, secretaryJobId: string): Art {
  for (const [art, muster] of MUSTER) {
    const treffer = pfad.match(muster)
    if (!treffer) continue
    if (treffer[1] !== secretaryJobId) throw new Error(`Teil ${pfad} gehört nicht zu Auftrag ${secretaryJobId}.`)
    return art
  }
  throw new Error(`Unbekannter Teil ${pfad} von Auftrag ${secretaryJobId}; das Gerät weiß nicht, wohin damit.`)
}

/** Text und Metadaten aus dem Auftrag (`results.structured_data.data`). */
function ergebnisDaten(daten: Record<string, unknown>, secretaryJobId: string): Record<string, unknown> {
  const sd = (daten.results as { structured_data?: unknown } | undefined)?.structured_data
  const inner = (sd as { data?: unknown } | null | undefined)?.data
  if (inner === null || typeof inner !== 'object' || Array.isArray(inner)) {
    throw new Error(`Auftrag ${secretaryJobId} ist fertig, nennt aber kein Ergebnis (results.structured_data.data fehlt).`)
  }
  const d = inner as Record<string, unknown>
  if (typeof d.extracted_text !== 'string') throw new Error(`Auftrag ${secretaryJobId} ist fertig, nennt aber keinen extrahierten Text.`)
  const aus: Record<string, unknown> = { extracted_text: d.extracted_text }
  if (d.metadata !== null && typeof d.metadata === 'object') aus.metadata = d.metadata
  return aus
}

const istZip = (t: AbgeholterTeil) => t.inhalt.length >= 4 && t.inhalt[0] === 0x50 && t.inhalt[1] === 0x4b

function base64(t: AbgeholterTeil): string {
  return Buffer.from(t.inhalt).toString('base64')
}

export function teileAlsRueckruf(abholung: AbholErgebnis, secretaryJobId: string): TeileRueckruf {
  const data = ergebnisDaten(abholung.daten, secretaryJobId)
  const genutzt: TeileRueckruf['genutzt'] = []
  const ungenutzt: TeileRueckruf['ungenutzt'] = []
  const je = new Map<Art, AbgeholterTeil>()
  for (const teil of abholung.teile) {
    const art = artDes(teil.pfad, secretaryJobId)
    if (je.has(art)) throw new Error(`Teil ${teil.pfad} kam zweimal; das Gerät ordnet ihn nicht zu.`)
    je.set(art, teil)
  }
  const nutze = (teil: AbgeholterTeil, feld: string, wert: unknown) => {
    data[feld] = wert
    genutzt.push({ pfad: teil.pfad, feld, bytes: teil.inhalt.length })
  }
  const zip = (teil: AbgeholterTeil): boolean => {
    if (istZip(teil)) return true
    // Wie die Rueckruf-Route bei der Adresse: kein ZIP heisst „keine Bilder“, kein Fehler.
    ungenutzt.push({ pfad: teil.pfad, grund: `kein ZIP (${teil.inhalt.length} Bytes, ${teil.typ})` })
    return false
  }

  const roh = je.get('ocr-roh')
  if (roh) {
    let wert: unknown
    try {
      wert = JSON.parse(Buffer.from(roh.inhalt).toString('utf8'))
    } catch {
      throw new Error(`Teil ${roh.pfad} ist kein JSON.`)
    }
    if (wert === null || typeof wert !== 'object') throw new Error(`Teil ${roh.pfad} ist kein JSON-Objekt.`)
    nutze(roh, 'mistral_ocr_raw', wert)
  }
  const seiten = je.get('seiten')
  if (seiten && zip(seiten)) {
    nutze(seiten, 'pages_archive_data', base64(seiten))
    data.pages_archive_filename = 'pages.zip'
  }
  const ocrBilder = je.get('ocr-bilder')
  const archiv = je.get('archiv')
  const ocrBilderGenutzt = ocrBilder !== undefined && zip(ocrBilder)
  if (ocrBilder && ocrBilderGenutzt) {
    nutze(ocrBilder, 'images_archive_data', base64(ocrBilder))
    data.images_archive_filename = 'mistral_ocr_images.zip'
  }
  if (archiv) {
    if (ocrBilder) ungenutzt.push({ pfad: archiv.pfad, grund: 'Mistral-Auftrag: Bilder kommen aus mistral-ocr-images' })
    else if (zip(archiv)) {
      nutze(archiv, 'images_archive_data', base64(archiv))
      data.images_archive_filename = 'images.zip'
    }
  }
  const md = je.get('markdown')
  if (md) ungenutzt.push({ pfad: md.pfad, grund: 'Text steht im Auftrag (extracted_text)' })
  return { body: { phase: 'completed', data }, genutzt, ungenutzt }
}
