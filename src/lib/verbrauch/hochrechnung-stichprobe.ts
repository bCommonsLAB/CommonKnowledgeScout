/**
 * @fileoverview Stichprobe der Hochrechnung lesen (Welle K5): gemessene
 * Eintraege aller Libraries und, fuer Transformation und Einbettung, der
 * Textumfang ihrer Quellen (Nachtrag 2.102.0).
 *
 * Aus fremden Libraries kommen nur Zahlen: Kosten, Mengen, Laengen — nie Text
 * oder Namen. Laesst sich eine fremde Library nicht lesen, fehlt sie in der
 * Stichprobe und wird gezaehlt; die eigene muss lesbar sein. Alle Lesewege
 * gehen ohne `createIndex` an die Sammlungen.
 */

import { leseGemessenenVerbrauch, type GemessenerVerbrauch } from '@/lib/repositories/erschliessung-hochrechnung-repo'
import { UmfangZeitlimitError, zaehleIndexUmfang, zaehleTwinUmfang } from '@/lib/repositories/textumfang-zaehlen'
import type { GemessenerEintrag } from './einheitspreise'
import type { VerbrauchSchritt } from './erschliessung-typen'
import { gemessenSchluessel } from './hochrechnung-planen'
import { transkriptAlsBezug, type UmfangMessung } from './umfangspreise'

export interface StichprobeAuftrag {
  libraryId: string
  stichprobeLibraries: ReadonlyArray<string>
  /** Name der Index-Sammlung je Library; `null` = die Library hat (noch) keine. */
  indexSammlungen: Readonly<Record<string, string | null>>
}

export interface StichprobeUmfang {
  /** Eintraege von Transformation und Einbettung ohne Quell-Kennung: fuer den Preis je Zeichen nicht nutzbar. */
  ohneQuelle: number
  /** Fremde Libraries, deren Textumfang sich nicht zaehlen liess; ihre Eintraege fehlen im Preis je Zeichen. */
  librariesNichtGezaehlt: number
  /**
   * Transformations-Jobs an Text-/Markdown-Quellen und Sammeldateien: Ihr Eingang
   * ist nicht das Transkript am Twin. Aus dem Preis je Zeichen ausgeschlossen —
   * sonst stuenden ihre Kosten ueber wenigen oder fremden Zeichen.
   */
  ausgeschlossenEingang: number
  /** Transformations-Jobs, deren Transkript im alten, nach Sprache geschluesselten Aufbau steht: da, aber nicht gezaehlt. */
  transkriptAlterAufbau: number
  /** Libraries, in denen die Zaehlung der Chunks das Zeitlimit ueberschritt: ihre Einbettungen fehlen im Preis je Zeichen. */
  indexZeitlimit: { eigene: boolean; fremde: number }
}

export interface StichprobeGelesen {
  eintraege: GemessenerEintrag[]
  /** Eintraege von Transformation und Einbettung MIT Quelle, samt Umfang (`null` = nicht zaehlbar). */
  messungen: UmfangMessung[]
  /** Eigene Library: Schluessel aus `gemessenSchluessel(sourceItemId, schritt)`. */
  gemessen: Set<string>
  /** Eigene Library: gemessene Eintraege ohne Quell-Kennung je Schritt. */
  gemessenOhneQuelle: Partial<Record<VerbrauchSchritt, number>>
  librariesMitMesswerten: number
  abgeschnitten: number
  nichtGelesen: number
  umfang: StichprobeUmfang
}

const grund = (error: unknown): string => (error instanceof Error ? error.message : String(error))

interface UmfangGezaehlt { messungen: UmfangMessung[]; ausgeschlossenEingang: number; transkriptAlterAufbau: number; zeitlimit: boolean }

/** Umfang der Quellen einer Library: Transkript je Quelle (Transformation) und Chunks je Dokument (Einbettung). */
async function zaehleUmfang(libraryId: string, indexSammlung: string | null, eintraege: ReadonlyArray<GemessenerVerbrauch>): Promise<UmfangGezaehlt> {
  const mitQuelle = (schritt: VerbrauchSchritt) => eintraege.flatMap((e) => (e.schritt === schritt && e.sourceItemId !== null ? [e.sourceItemId] : []))
  const twins = await zaehleTwinUmfang(libraryId, [...new Set(mitQuelle('transformation'))])
  // Ohne Index-Sammlung ist der Umfang der Einbettung nicht zaehlbar — die Eintraege bleiben, mit `zeichen: null`.
  let index = new Map<string, number>()
  let zeitlimit = false
  if (indexSammlung !== null) {
    try {
      index = await zaehleIndexUmfang(indexSammlung, libraryId, [...new Set(mitQuelle('einbettung'))])
    } catch (error) {
      // Nur das Zeitlimit ist ein benannter Zustand; die Transformations-Eintraege der Library bleiben nutzbar.
      if (!(error instanceof UmfangZeitlimitError)) throw error
      zeitlimit = true
      console.error('[verbrauch/hochrechnung] Stichprobe:', error.message)
    }
  }
  const g: UmfangGezaehlt = { messungen: [], ausgeschlossenEingang: 0, transkriptAlterAufbau: 0, zeitlimit }
  for (const e of eintraege) {
    if (e.sourceItemId === null) continue
    if (e.schritt === 'einbettung') g.messungen.push({ libraryId, jobId: e.jobId, schritt: e.schritt, aufrufe: e.aufrufe, zeichen: index.get(e.sourceItemId) ?? null })
    if (e.schritt !== 'transformation') continue
    const twin = twins.get(e.sourceItemId)
    const bezug = twin === undefined ? { grund: 'umfang_unbekannt' as const } : transkriptAlsBezug(twin)
    if ('grund' in bezug && bezug.grund === 'eingang_nicht_transkript') {
      g.ausgeschlossenEingang += 1
      continue
    }
    if ('grund' in bezug && bezug.grund === 'transkript_alter_aufbau') g.transkriptAlterAufbau += 1
    g.messungen.push({ libraryId, jobId: e.jobId, schritt: e.schritt, aufrufe: e.aufrufe, zeichen: 'zeichen' in bezug ? bezug.zeichen : null })
  }
  return g
}

export async function leseStichprobe(a: StichprobeAuftrag): Promise<StichprobeGelesen> {
  const s: StichprobeGelesen = {
    eintraege: [], messungen: [], gemessen: new Set(), gemessenOhneQuelle: {}, librariesMitMesswerten: 0, abgeschnitten: 0, nichtGelesen: 0,
    umfang: { ohneQuelle: 0, librariesNichtGezaehlt: 0, ausgeschlossenEingang: 0, transkriptAlterAufbau: 0, indexZeitlimit: { eigene: false, fremde: 0 } },
  }
  for (const libraryId of a.stichprobeLibraries) {
    const eigen = libraryId === a.libraryId
    let gelesen: Awaited<ReturnType<typeof leseGemessenenVerbrauch>>
    try {
      gelesen = await leseGemessenenVerbrauch(libraryId)
    } catch (error) {
      // Die eigene Library muss lesbar sein. Eine fremde, die scheitert, fehlt in der Stichprobe — gezaehlt und gemeldet.
      if (eigen) throw error
      s.nichtGelesen += 1
      console.error('[verbrauch/hochrechnung] Stichprobe: Messwerte einer Library nicht gelesen:', grund(error))
      continue
    }
    if (gelesen.abgeschnitten) s.abgeschnitten += 1
    if (gelesen.eintraege.length > 0) s.librariesMitMesswerten += 1
    for (const e of gelesen.eintraege) {
      s.eintraege.push({ libraryId, jobId: e.jobId, schritt: e.schritt, aufrufe: e.aufrufe })
      if (e.sourceItemId === null && (e.schritt === 'transformation' || e.schritt === 'einbettung')) s.umfang.ohneQuelle += 1
      if (!eigen) continue
      if (e.sourceItemId !== null) s.gemessen.add(gemessenSchluessel(e.sourceItemId, e.schritt))
      else s.gemessenOhneQuelle[e.schritt] = (s.gemessenOhneQuelle[e.schritt] ?? 0) + 1
    }
    if (!(libraryId in a.indexSammlungen)) throw new Error(`Hochrechnung: Fuer die Library ${libraryId} ist keine Index-Sammlung angegeben (auch nicht „keine")`)
    try {
      const g = await zaehleUmfang(libraryId, a.indexSammlungen[libraryId], gelesen.eintraege)
      s.messungen.push(...g.messungen)
      s.umfang.ausgeschlossenEingang += g.ausgeschlossenEingang
      s.umfang.transkriptAlterAufbau += g.transkriptAlterAufbau
      if (g.zeitlimit && eigen) s.umfang.indexZeitlimit.eigene = true
      else if (g.zeitlimit) s.umfang.indexZeitlimit.fremde += 1
    } catch (error) {
      if (eigen) throw error
      s.umfang.librariesNichtGezaehlt += 1
      console.error('[verbrauch/hochrechnung] Stichprobe: Textumfang einer Library nicht gezaehlt:', grund(error))
    }
  }
  return s
}
