/**
 * @fileoverview Altbestand einer Library hochrechnen (Welle K5, Teile 2–3):
 * Stichprobe lesen, Preise bilden, Bestand zaehlen, Posten schreiben.
 *
 * Laeuft nur im ausdruecklichen Nachtrag (Werkzeug `verbrauch_nachtragen`) —
 * laufende Jobs werden nie geschaetzt. Die Stichprobe ist plattformweit: Eine
 * einzelne Library hat kurz nach Beginn der Messung zu wenige gemessene Laeufe.
 * Aus fremden Libraries kommen nur Zahlen (Kosten, Mengen), keine Namen.
 *
 * Alles vor dem Schreiben ist reines Lesen ohne `createIndex`: Die Vorschau
 * legt in keiner Library etwas an.
 */

import { leseIngestierteFileIds, zaehleTwinBestand } from '@/lib/repositories/bestand-zaehlen'
import { ersetzeHochrechnung, leseHochrechnungen, type HochrechnungErsetzt, type HochrechnungSchreiben } from '@/lib/repositories/erschliessung-hochrechnung-repo'
import { UmfangZeitlimitError, zaehleIndexUmfang, zaehleTwinUmfang } from '@/lib/repositories/textumfang-zaehlen'
import { einheitspreise, preisAngabe, type PreisAngabe } from './einheitspreise'
import type { VerbrauchSchritt } from './erschliessung-typen'
import { zieheOhneQuelleAb, type AbzugBericht } from './hochrechnung-abzug'
import { hochrechnungPlanen, type HochrechnungAuslass, type HochrechnungPosten, type QuellBestand } from './hochrechnung-planen'
import { leseStichprobe, type StichprobeUmfang } from './hochrechnung-stichprobe'
import { STICHPROBE_MIN_JOBS, quellArtAusName, rundeUsd, type QuellArt } from './hochrechnung-typen'
import { transkriptAlsBezug, trenneNachStichprobe, umfangspreise, type UmfangSchritt } from './umfangspreise'

export interface HochrechnungAuftrag {
  libraryId: string
  /** Name der Index-Sammlung der Library (`getCollectionNameForLibrary`). */
  libraryKey: string
  vorschau: boolean
  /** Kennung dieses Laufs; wird Teil der gespeicherten Eintraege. */
  lauf: string
  /** Zeit des Laufs (ISO-8601, UTC). */
  jetzt: string
  /** Libraries der Stichprobe (plattformweit); die eigene gehoert dazu. */
  stichprobeLibraries: ReadonlyArray<string>
  /** Index-Sammlung je FREMDER Library der Stichprobe (`null` = keine); fuer die eigene gilt `libraryKey`. */
  indexSammlungen: Readonly<Record<string, string | null>>
  /** true = gemessene Jobs ohne Quell-Kennung je Schritt von der Schaetzung abziehen. Vorgabe des Werkzeugs: false. */
  ohneQuelleAbziehen: boolean
}

export interface HochrechnungErgebnis {
  lauf: string
  datum: string
  posten: HochrechnungPosten[]
  ausgelassen: HochrechnungAuslass[]
  /** Summe aller Posten in US-Dollar; `null`, wenn es keinen Posten gibt. */
  summeUsd: number | null
  /** Benutzte Preise. */
  preise: PreisAngabe[]
  /** Preise je Zeichen bzw. je Modell, deren Stichprobe unter `mindestJobs` liegt: gebildet, nicht benutzt. */
  preiseNichtBenutzt: PreisAngabe[]
  bestand: {
    quellen: number
    jeArt: Partial<Record<QuellArt, number>>
    mitTranskript: number
    transformationen: number
    /** Transformationen, deren Frontmatter `llm_model` traegt (seit 2.102.0 gestempelt). */
    transformationenMitModell: number
    /** Quellen mit Transformation, deren Transkript als Text am Twin steht UND ihr Eingang war (Umfang zaehlbar). */
    mitTranskriptUmfang: number
    /** Quellen mit Transformation, deren Eingang nicht das Transkript ist (Text, Markdown, Sammeldatei): je Stueck. */
    eingangNichtTranskript: number
    /** Quellen mit Transformation, deren Transkript im alten Aufbau steht: da, aber nicht gezaehlt. */
    transkriptAlterAufbau: number
    ingestiert: number
    /** Ingestierte Dokumente, deren Chunks im Index zaehlbar sind. */
    ingestiertMitUmfang: number
    /** PDFs mit gespeicherter Seitenzahl bzw. Aufnahmen mit gespeicherter Dauer. */
    mitSeitenzahl: number
    /** Davon PDFs, deren Seitenzahl aus dem Feld `pages` einer Transformation stammt (vom Sprachmodell gelesen). */
    seitenAusTransformation: number
    mitDauer: number
  }
  /** `nichtGelesen` = fremde Libraries, deren Messwerte sich nicht lesen liessen; sie fehlen in der Stichprobe. */
  stichprobe: { libraries: number; librariesMitMesswerten: number; eintraege: number; abgeschnitten: number; nichtGelesen: number }
  /** Grundlage der Preise je Zeichen: was einging und was nicht (Felder der Stichprobe siehe `StichprobeUmfang`). */
  umfang: Omit<StichprobeUmfang, 'ohneQuelle'> & {
    mindestJobs: number
    /** Gemessene Eintraege von Transformation und Einbettung mit Quell-Kennung, die in den Preis je Zeichen eingehen koennen. */
    eintraegeMitQuelle: number
    eintraegeOhneQuelle: number
    /** Davon ohne zaehlbaren Umfang, je Schritt. */
    ohneUmfang: Partial<Record<UmfangSchritt, number>>
  }
  /** Gemessene Eintraege der Library ohne Quell-Kennung, je Schritt: ihre Quellen sind nicht erkennbar und koennen zusaetzlich geschaetzt sein. */
  gemessenOhneQuelle: Partial<Record<VerbrauchSchritt, number>>
  /** `null` = `ohneQuelleAbziehen` war aus (Vorgabe): nichts abgezogen. */
  abgezogen: AbzugBericht[] | null
  /** Vorschau: was ein Lauf ersetzen wuerde; sonst: was ersetzt wurde. */
  vorgaenger: { laeufe: string[]; eintraege: number }
  geschrieben: HochrechnungErsetzt | null
}

function schreibPosten(p: HochrechnungPosten, lauf: string, datum: string): HochrechnungSchreiben {
  return {
    schritt: p.schritt,
    hochrechnung: {
      lauf, datum, art: p.art, einheit: p.einheit, menge: rundeUsd(p.menge), dokumente: p.dokumente,
      preisJeEinheitUsd: p.preis === null ? 0 : p.preis.preisUsd, kostenUsd: p.kostenUsd, energieWh: p.energieWh, ohneModell: p.ohneModell,
      stichprobe: p.preis === null ? { zeilen: 0, jobs: 0, menge: 0, libraries: 0 } : p.preis.stichprobe,
      // Nur, wo der Posten sie traegt: `modell: null` heisst „nicht vermerkt", ein fehlendes Feld „kein Modell am Bestand".
      ...(p.modell !== undefined ? { modell: p.modell, preisJeModell: p.preisJeModell === true } : {}),
      ...(p.rueckfall !== undefined ? { rueckfall: p.rueckfall } : {}),
      ...(p.abgezogenDokumente !== undefined ? { abgezogenDokumente: p.abgezogenDokumente } : {}),
    },
  }
}

export async function rechneAltbestandHoch(a: HochrechnungAuftrag): Promise<HochrechnungErgebnis> {
  if (!a.stichprobeLibraries.includes(a.libraryId)) throw new Error(`Hochrechnung: Die Library ${a.libraryId} fehlt in ihrer eigenen Stichprobe`)

  // 1. Stichprobe: gemessene Eintraege aller Libraries, dazu der Textumfang ihrer Quellen.
  const stichprobe = await leseStichprobe({
    libraryId: a.libraryId, stichprobeLibraries: a.stichprobeLibraries, indexSammlungen: { ...a.indexSammlungen, [a.libraryId]: a.libraryKey },
  })
  const jeZeichen = umfangspreise(stichprobe.messungen)
  const { benutzbar: preise, zuKlein } = trenneNachStichprobe([...einheitspreise(stichprobe.eintraege), ...jeZeichen.preise])

  // 2. Bestand zaehlen und planen.
  // Ueberschreitet die Zaehlung der Chunks das Zeitlimit, bricht der Lauf nicht ab: Die Einbettung wird je Dokument gerechnet, mit eigenem Grund.
  let indexZeitlimit = false
  const indexUmfang = zaehleIndexUmfang(a.libraryKey, a.libraryId, null).catch((error: unknown) => {
    if (!(error instanceof UmfangZeitlimitError)) throw error
    indexZeitlimit = true
    console.error('[verbrauch/hochrechnung] Bestand:', error.message)
    return new Map<string, number>()
  })
  const [zeilen, twinUmfang, ingestiert, indexZeichen, vorgaengerDocs] = await Promise.all([
    zaehleTwinBestand(a.libraryId), zaehleTwinUmfang(a.libraryId, null), leseIngestierteFileIds(a.libraryKey, a.libraryId), indexUmfang, leseHochrechnungen(a.libraryId),
  ])
  const quellen = zeilen.map((z): QuellBestand & { seitenAus: typeof z.seitenAus } => {
    const umfang = twinUmfang.get(z.sourceId)
    // Dieselbe Regel wie in der Stichprobe: Das Transkript zaehlt nur, wo es der Eingang der Transformation war.
    const bezug = umfang === undefined ? { grund: 'umfang_unbekannt' as const } : transkriptAlsBezug({ ...umfang, sourceName: z.sourceName })
    return {
      ...z, transformationsModelle: (umfang?.modelle ?? []).slice(0, z.transformationen),
      ...('zeichen' in bezug ? { transkriptZeichen: bezug.zeichen } : { transkriptZeichen: null, transkriptGrund: bezug.grund }),
    }
  })
  const plan = hochrechnungPlanen({
    quellen, ingestiert, gemessen: stichprobe.gemessen, preise, indexZeichen, preiseZuKlein: zuKlein,
    ...(indexZeitlimit ? { indexGrund: 'umfang_zeitlimit' as const } : {}),
  })
  const abzug = a.ohneQuelleAbziehen ? zieheOhneQuelleAb(plan.posten, stichprobe.gemessenOhneQuelle) : null
  const posten = abzug === null ? plan.posten : abzug.posten

  const jeArt: Partial<Record<QuellArt, number>> = {}
  for (const q of quellen) {
    const art = quellArtAusName(q.sourceName)
    jeArt[art] = (jeArt[art] ?? 0) + 1
  }
  const ingestiertEindeutig = new Set(ingestiert)

  // 3. Schreiben (nie in der Vorschau): erst neu, dann die Vorgaenger entfernen.
  const geschrieben = a.vorschau ? null : await ersetzeHochrechnung(a.libraryId, a.lauf, posten.map((p) => schreibPosten(p, a.lauf, a.jetzt)))
  const vorgaengerLaeufe = [...new Set(vorgaengerDocs.flatMap((d) => (d.nachtragLauf ? [d.nachtragLauf] : [])))].sort()

  return {
    lauf: a.lauf,
    datum: a.jetzt,
    posten,
    ausgelassen: plan.ausgelassen,
    summeUsd: posten.length === 0 ? null : rundeUsd(posten.reduce((s, p) => s + p.kostenUsd, 0)),
    preise: preise.map(preisAngabe),
    preiseNichtBenutzt: zuKlein.map(preisAngabe),
    bestand: {
      quellen: quellen.length,
      jeArt,
      mitTranskript: quellen.filter((q) => q.hatTranskript).length,
      transformationen: quellen.reduce((s, q) => s + q.transformationen, 0),
      transformationenMitModell: quellen.reduce((s, q) => s + q.transformationsModelle.length, 0),
      mitTranskriptUmfang: quellen.filter((q) => q.transformationen > 0 && q.transkriptZeichen !== null).length,
      eingangNichtTranskript: quellen.filter((q) => q.transformationen > 0 && q.transkriptGrund === 'eingang_nicht_transkript').length,
      transkriptAlterAufbau: quellen.filter((q) => q.transformationen > 0 && q.transkriptGrund === 'transkript_alter_aufbau').length,
      ingestiert: ingestiertEindeutig.size,
      ingestiertMitUmfang: [...ingestiertEindeutig].filter((id) => indexZeichen.has(id)).length,
      mitSeitenzahl: quellen.filter((q) => q.seiten !== null && quellArtAusName(q.sourceName) === 'pdf').length,
      seitenAusTransformation: quellen.filter((q) => q.seitenAus === 'transformation' && quellArtAusName(q.sourceName) === 'pdf').length,
      mitDauer: quellen.filter((q) => q.sekunden !== null && quellArtAusName(q.sourceName) === 'aufnahme').length,
    },
    stichprobe: {
      libraries: a.stichprobeLibraries.length, librariesMitMesswerten: stichprobe.librariesMitMesswerten, eintraege: stichprobe.eintraege.length,
      abgeschnitten: stichprobe.abgeschnitten, nichtGelesen: stichprobe.nichtGelesen,
    },
    umfang: {
      mindestJobs: STICHPROBE_MIN_JOBS, eintraegeMitQuelle: stichprobe.messungen.length, eintraegeOhneQuelle: stichprobe.umfang.ohneQuelle,
      ohneUmfang: jeZeichen.ohneUmfang, librariesNichtGezaehlt: stichprobe.umfang.librariesNichtGezaehlt,
      ausgeschlossenEingang: stichprobe.umfang.ausgeschlossenEingang, transkriptAlterAufbau: stichprobe.umfang.transkriptAlterAufbau,
      // Eigene Library: Zeitlimit in der Stichprobe ODER beim Zaehlen des Bestands.
      indexZeitlimit: { eigene: stichprobe.umfang.indexZeitlimit.eigene || indexZeitlimit, fremde: stichprobe.umfang.indexZeitlimit.fremde },
    },
    gemessenOhneQuelle: stichprobe.gemessenOhneQuelle,
    abgezogen: abzug === null ? null : abzug.abgezogen,
    vorgaenger: { laeufe: vorgaengerLaeufe, eintraege: vorgaengerDocs.length },
    geschrieben,
  }
}
