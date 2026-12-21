/**
 * Welle Q2-Sichtbarkeit — was die Abnahme Q2 ueber die Bruecke sehen muss.
 *
 * - dokument_lesen zeigt „Original öffnen“, den PDF-Knopf und die Fundstelle
 *   nach derselben Regel wie die Ansicht (Schritte 2, 3, 6 des Handovers).
 * - job_status sagt, ob ein PDF hochgeladen wurde und warum nicht (Schritt 4),
 *   und nennt Befunde nur, wo ein gewolltes Hochladen ausblieb.
 */
import { describe, expect, it } from 'vitest'
import { lesersichtAusMeta, lesersichtKurz } from '@/lib/mcp/lesersicht'
import { originalSichtAusMeta } from '@/lib/mcp/lesersicht-original'
import { ereignisseAusTrace } from '@/lib/mcp/job-ereignisse'
import { befundeFuerJob } from '@/lib/mcp/job-befunde'
import { originaleAusEreignissen, originaleBefunde } from '@/lib/mcp/job-originale'
import { originaleImIngest } from '@/lib/ingestion/originale-im-ingest'
import { entscheidungAttribute, pdfAttribute, pdfAusgangslage, warumKeineKopie } from '@/lib/ingestion/originale-ereignisse'

const ORIGINAL = 'https://example.org/katalog/massnahme-12.pdf'
const FUNDSTELLE = 'https://example.org/katalog'

describe('originalSichtAusMeta (dokument_lesen)', () => {
  it('link: Knopf „Original öffnen“ und Fundstelle mit Adresse', () => {
    expect(originalSichtAusMeta({
      original_display: 'link', original_url: ORIGINAL, source: 'Klimaplan', source_url: FUNDSTELLE,
    })).toEqual({
      anzeige: 'link', originalOeffnen: ORIGINAL, url: null,
      fundstelle: { beschriftung: 'Klimaplan', adresse: FUNDSTELLE },
    })
  })

  it('ohne Eintrag gilt copy: kein Link zum Original, url als PDF-Knopf', () => {
    const sicht = originalSichtAusMeta({ original_url: ORIGINAL, url: 'https://blob.example.net/c/lib/books/x/Bericht.pdf?sv=1' })
    expect(sicht.anzeige).toBe('copy')
    expect(sicht.originalOeffnen).toBeNull()
    expect(sicht.url).toEqual({ adresse: 'https://blob.example.net/c/lib/books/x/Bericht.pdf?sv=1', art: 'pdf' })
    expect(sicht.fundstelle).toBeNull()
  })

  it('none: kein Link zum Original, Fundstelle bleibt (Host als Beschriftung)', () => {
    const sicht = originalSichtAusMeta({ original_display: 'none', original_url: ORIGINAL, source_url: FUNDSTELLE })
    expect(sicht.originalOeffnen).toBeNull()
    expect(sicht.fundstelle).toEqual({ beschriftung: 'example.org', adresse: FUNDSTELLE })
  })

  it('intern (Adressen entfernt): kein Link, Fundstelle nur als Name — sichtbar statt still', () => {
    const sicht = originalSichtAusMeta({ original_display: 'link', source: 'Klimaplan' })
    expect(sicht.originalOeffnen).toBeNull()
    expect(sicht.fundstelle).toEqual({ beschriftung: 'Klimaplan', adresse: null })
  })

  it('url ohne PDF-Endung ist der Knopf „Quelle öffnen“', () => {
    expect(originalSichtAusMeta({ url: 'https://example.org/seite' }).url).toEqual({ adresse: 'https://example.org/seite', art: 'quelle' })
  })

  it('steht in lesersichtAusMeta und als Kurzform in lesersichtKurz', () => {
    const meta = { original_display: 'link', original_url: ORIGINAL, source: 'Klimaplan' }
    expect(lesersichtAusMeta({ docMetaJson: meta }).original.originalOeffnen).toBe(ORIGINAL)
    expect(lesersichtKurz(meta)).toMatchObject({ originalOeffnen: true, fundstelle: true })
    expect(lesersichtKurz({})).toMatchObject({ originalOeffnen: false, fundstelle: false })
  })
})

describe('Ereignisse des Ingest (originale-ereignisse)', () => {
  const nurVerarbeiten = originaleImIngest({
    libraryConfig: { originalStorage: 'process_only', originalDisplay: 'link' },
    meta: { original_url: ORIGINAL }, freigabe: 'oeffentlich', wo: 'a',
  })

  it('Entscheidung mit Herkunft und Link', () => {
    expect(entscheidungAttribute(nurVerarbeiten)).toEqual({
      storage: 'process_only', storageHerkunft: 'library', display: 'link', displayHerkunft: 'library',
      freigabe: 'oeffentlich', kopieInWebSpeicher: false, seitenbilderInWebSpeicher: false,
      linkZumOriginal: ORIGINAL, befunde: [],
    })
  })

  it('Widerspruch copy an der Datei, process_only an der Library: kein Upload, warum nennt storage', () => {
    const o = originaleImIngest({
      libraryConfig: { originalStorage: 'process_only', originalDisplay: 'link' },
      meta: { original_url: ORIGINAL, original_display: 'copy' }, freigabe: 'oeffentlich', wo: 'a',
    })
    expect(warumKeineKopie(o)).toEqual(['original_storage process_only'])
    expect(pdfAusgangslage({ originale: o, hochladen: false, hinweis: null, providerDa: true }))
      .toEqual({ hochgeladen: false, grund: 'ablage_regel', warum: ['original_storage process_only'] })
    expect(entscheidungAttribute(o).befunde).toHaveLength(1)
  })

  it('Bestandsregel, fehlender Speicherzugang, Upload offen', () => {
    const vorgabe = originaleImIngest({ libraryConfig: undefined, meta: {}, freigabe: 'oeffentlich', wo: 'a' })
    expect(pdfAusgangslage({ originale: vorgabe, hochladen: false, hinweis: 'url gesetzt', providerDa: true }))
      .toEqual({ hochgeladen: false, grund: 'bestandsregel', meldung: 'url gesetzt' })
    expect(pdfAusgangslage({ originale: vorgabe, hochladen: true, hinweis: null, providerDa: false }))
      .toEqual({ hochgeladen: false, grund: 'kein_speicher_zugang' })
    expect(pdfAusgangslage({ originale: vorgabe, hochladen: true, hinweis: null, providerDa: true })).toBeNull()
  })

  it('intern: warum nennt die Freigabe', () => {
    const o = originaleImIngest({ libraryConfig: undefined, meta: {}, freigabe: 'intern', wo: 'a' })
    expect(warumKeineKopie(o)).toEqual(['Freigabe intern'])
  })
})

/** Job mit den drei neuen Ereignissen, so wie der Ingest sie schreibt. */
function job(pdf: Record<string, unknown>, entscheidung: Record<string, unknown>) {
  return {
    trace: {
      events: [
        { ts: '2026-12-20T22:00:00.000Z', spanId: 'ingest', name: 'originale_entscheidung', attributes: entscheidung },
        { ts: '2026-12-20T22:00:01.000Z', spanId: 'ingest', name: 'originale_anhaenge', attributes: { zurueckgehalten: ['Massnahme 12.pdf'], warum: ['original_storage process_only'] } },
        { ts: '2026-12-20T22:00:02.000Z', spanId: 'ingest', name: 'original_pdf', attributes: pdf },
      ],
    },
  }
}

describe('job_status: originale und Befunde', () => {
  const o = originaleImIngest({
    libraryConfig: { originalStorage: 'process_only', originalDisplay: 'link' },
    meta: { original_url: ORIGINAL, original_display: 'copy' }, freigabe: 'oeffentlich', wo: 'a',
  })

  it('fasst die Ereignisse zusammen: nicht hochgeladen, warum, zurueckgehaltene Anhaenge', () => {
    const ereignisse = ereignisseAusTrace(job(pdfAttribute({ hochgeladen: false, grund: 'ablage_regel', warum: warumKeineKopie(o) }), entscheidungAttribute(o)))
    expect(ereignisse.map((e) => e.name)).toEqual(['originale_entscheidung', 'originale_anhaenge', 'original_pdf'])
    expect(originaleAusEreignissen(ereignisse)).toEqual({
      storage: 'process_only (library)', display: 'copy (datei)', freigabe: 'oeffentlich',
      kopieInWebSpeicher: false, seitenbilderInWebSpeicher: false, linkZumOriginal: null,
      pdf: { hochgeladen: false, grund: 'ablage_regel', warum: ['original_storage process_only'] },
      anhaengeZurueckgehalten: ['Massnahme 12.pdf'],
    })
  })

  it('Befund: der Widerspruch ja, das gewollte Nicht-Hochladen nein', () => {
    const ereignisse = ereignisseAusTrace(job(pdfAttribute({ hochgeladen: false, grund: 'ablage_regel' }), entscheidungAttribute(o)))
    const befunde = befundeFuerJob({ status: 'completed', steps: [], ereignisse })
    expect(befunde).toHaveLength(1)
    expect(befunde[0]).toMatch(/^Original: original_display ist "copy", original_storage aber "process_only"/)
  })

  it('Befund: gewolltes Hochladen gescheitert', () => {
    const vorgabe = originaleImIngest({ libraryConfig: undefined, meta: {}, freigabe: 'oeffentlich', wo: 'a' })
    const ereignisse = ereignisseAusTrace(job(pdfAttribute({ hochgeladen: false, grund: 'fehler', meldung: 'Timeout' }), entscheidungAttribute(vorgabe)))
    expect(originaleBefunde(ereignisse)).toEqual(['Original-PDF: nicht hochgeladen, Upload fehlgeschlagen (Timeout)'])
  })

  it('hochgeladen: Adresse steht da, kein Befund', () => {
    const vorgabe = originaleImIngest({ libraryConfig: undefined, meta: {}, freigabe: 'oeffentlich', wo: 'a' })
    const ereignisse = ereignisseAusTrace(job(pdfAttribute({ hochgeladen: true, grund: 'hochgeladen', adresse: 'https://blob/x.pdf' }), entscheidungAttribute(vorgabe)))
    expect(originaleAusEreignissen(ereignisse)?.pdf).toEqual({ hochgeladen: true, grund: 'hochgeladen', adresse: 'https://blob/x.pdf' })
    expect(originaleBefunde(ereignisse)).toEqual([])
  })

  it('Job ohne Ingest: originale ist null', () => {
    expect(originaleAusEreignissen([])).toBeNull()
  })
})
