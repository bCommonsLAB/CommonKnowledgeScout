/**
 * @fileoverview Altbestand auszaehlen und hochrechnen (Welle K5). Rein, ohne Datenbank.
 *
 * Geschaetzt wird ein Schritt fuer eine Quelle nur, wenn er nachweislich
 * stattgefunden hat (Artefakt vorhanden) UND es fuer Quelle und Schritt keinen
 * gemessenen Eintrag gibt. Der Preis ist der genaueste, den die Daten tragen:
 * je Seite bzw. Sekunde (Extraktion; die Dauer einer Aufnahme notfalls aus der
 * Laenge des Transkripts, `aufnahmedauer.ts`) und je Zeichen (Transformation,
 * Einbettung), sonst je Stueck (`STUECK_BEDEUTUNG`) — der Posten nennt dann den
 * Grund (`rueckfall`). Eine Transformation mit `llm_model` bekommt den Preis
 * ihres Modells, wenn die Stichprobe einen hergibt. Ohne Stichprobe gibt es
 * keine Schaetzung — der Teil wird gezaehlt und mit Grund gemeldet.
 */

import { kodiereQuellKennung } from '@/lib/secretary/korrelation'
import { dauerAusTranskript, type DauerVerhaeltnis } from './aufnahmedauer'
import { SCHRITTE_JE_ARTEFAKT, findePreis, type EinheitsPreis } from './einheitspreise'
import { energieWhJeEinheit, rundeWh } from './energie'
import type { VerbrauchSchritt } from './erschliessung-typen'
import { quellArtAusName, rundeUsd, type AuslassGrund, type HochrechnungEinheit, type MengeAus, type QuellArt, type RueckfallGrund } from './hochrechnung-typen'

/** Was sich je Quelle zaehlen laesst, ohne Dateiinhalte zu lesen. */
export interface QuellBestand {
  sourceId: string
  sourceName: string
  hatTranskript: boolean
  /** Transformationen am Twin (Vorlage mal Sprache). */
  transformationen: number
  /** Seitenzahl aus den Seitenbildern, sonst aus dem Feld `pages` einer Transformation; `null`, wenn sie nirgends steht. */
  seiten: number | null
  /** Dauer der Aufnahme aus dem Frontmatter des Transkripts; `null`, wenn sie dort nicht steht. */
  sekunden: number | null
  /** Zeichen des Transkripts, soweit es der Eingang der Transformation war (`transkriptAlsBezug`); sonst `null`. Bei Aufnahmen auch Grundlage der geschaetzten Dauer. */
  transkriptZeichen: number | null
  /** Warum `transkriptZeichen` fehlt; ohne Angabe `umfang_unbekannt`. */
  transkriptGrund?: RueckfallGrund
  /** `llm_model` der Transformationen, die eines tragen; die uebrigen sind ohne Modell (aller Bestand vor 2.102.0). */
  transformationsModelle: ReadonlyArray<string>
}

export interface HochrechnungEingabe {
  quellen: ReadonlyArray<QuellBestand>
  /** `fileId` der ingestierten Dokumente (Meta-Dokumente des Index). */
  ingestiert: ReadonlyArray<string>
  /** Gemessen: Schluessel aus `gemessenSchluessel(sourceItemId, schritt)`. */
  gemessen: ReadonlySet<string>
  /** Nur benutzbare Preise (siehe `trenneNachStichprobe`). */
  preise: ReadonlyArray<EinheitsPreis>
  /** Zeichen der Chunks je ingestiertem Dokument (`fileId`); fehlt eines, ist sein Umfang nicht zaehlbar. */
  indexZeichen: ReadonlyMap<string, number>
  /** Warum ein Dokument in `indexZeichen` fehlt, wenn die Zaehlung als Ganzes ausfiel (Zeitlimit); ohne Angabe `umfang_unbekannt`. */
  indexGrund?: RueckfallGrund
  /** Preise, die wegen zu kleiner Stichprobe nicht benutzt werden — nur fuer den Grund des Rueckfalls. */
  preiseZuKlein: ReadonlyArray<EinheitsPreis>
  /** Sekunden je Zeichen aus der Stichprobe; fehlt es, bleibt eine Aufnahme ohne Dauer je Dokument (`ohne_dauerverhaeltnis`). */
  dauer?: DauerVerhaeltnis
}

export interface HochrechnungPosten {
  schritt: VerbrauchSchritt
  art: QuellArt | null
  einheit: HochrechnungEinheit
  dokumente: number
  menge: number
  /** `null` nur bei `ohneModell`. */
  preis: EinheitsPreis | null
  kostenUsd: number
  /** Energie in Wh (obere Grenze): Seiten und Sekunden aus der Menge, sonst aus der Stichprobe des Preises; 0 bei `ohneModell`. */
  energieWh: number
  ohneModell: boolean
  /** Nur Transformation und Bildanalyse: Modell der Artefakte aus `llm_model` (`null` = dort nicht vermerkt); `preisJeModell` true = Preis nur aus Laeufen dieses Modells. */
  modell?: string | null
  preisJeModell?: boolean
  /** Transformation und Einbettung: `null` = je Zeichen; sonst, warum je Stueck gerechnet ist. Aufnahme ohne Dauer: warum je Dokument. */
  rueckfall?: RueckfallGrund | null
  /** Nur Aufnahmen: die Sekunden sind aus der Laenge des Transkripts GESCHAETZT, nicht an der Quelle gespeichert. */
  mengeAus?: MengeAus
  /** Nur mit `ohneQuelleAbziehen` (siehe `hochrechnung-abzug.ts`). */
  abgezogenDokumente?: number
}

export interface HochrechnungAuslass {
  schritt: VerbrauchSchritt
  art: QuellArt | null
  /** `null` = nicht auszaehlbar. */
  dokumente: number | null
  grund: AuslassGrund
}

export interface HochrechnungPlan {
  posten: HochrechnungPosten[]
  ausgelassen: HochrechnungAuslass[]
}

export const gemessenSchluessel = (sourceItemId: string, schritt: VerbrauchSchritt): string => `${sourceItemId}\u0000${schritt}`

/** Wege ohne Modell: Extraktion kostet dort nichts und wird als 0 festgehalten, nicht uebergangen. */
const OHNE_MODELL: ReadonlySet<QuellArt> = new Set<QuellArt>(['office', 'text'])
/** Schritte, deren Ergebnis am Bestand nicht zaehlbar ist, ohne Inhalte zu lesen. */
const NICHT_AUSZAEHLBAR: ReadonlyArray<VerbrauchSchritt> = ['uebersetzung', 'cover', 'beziehungen', 'ueberschneidung']

/** Zusatz eines Postens: Modell des Bestands, Herkunft des Preises, Grund des Rueckfalls, Herkunft der Menge. */
type Zusatz = Pick<HochrechnungPosten, 'modell' | 'preisJeModell' | 'rueckfall' | 'mengeAus'>
type Gruppe = Omit<HochrechnungPosten, 'kostenUsd' | 'energieWh' | 'abgezogenDokumente'>

export function hochrechnungPlanen(e: HochrechnungEingabe): HochrechnungPlan {
  const gruppen = new Map<string, Gruppe>()
  const auslass = new Map<string, HochrechnungAuslass>()
  const istGemessen = (sourceId: string, schritt: VerbrauchSchritt) =>
    e.gemessen.has(gemessenSchluessel(sourceId, schritt)) || e.gemessen.has(gemessenSchluessel(kodiereQuellKennung(sourceId), schritt))

  const lasseAus = (schritt: VerbrauchSchritt, art: QuellArt | null, grund: AuslassGrund, dokumente: number) => {
    const schluessel = `${schritt}|${art ?? ''}|${grund}`
    const vorhanden = auslass.get(schluessel)
    if (vorhanden && vorhanden.dokumente !== null) vorhanden.dokumente += dokumente
    else auslass.set(schluessel, { schritt, art, dokumente, grund })
  }
  const zaehle = (schritt: VerbrauchSchritt, art: QuellArt | null, einheit: HochrechnungEinheit, menge: number, dokumente: number, preis: EinheitsPreis | null, zusatz: Zusatz = {}) => {
    const schluessel = [schritt, art ?? '', einheit, zusatz.modell ?? '', zusatz.modell === undefined ? '' : String(zusatz.preisJeModell), zusatz.rueckfall ?? '', zusatz.mengeAus ?? ''].join('\u0000')
    const g = gruppen.get(schluessel) ?? { schritt, art, einheit, dokumente: 0, menge: 0, preis, ohneModell: preis === null, ...zusatz }
    g.dokumente += dokumente
    g.menge += menge
    gruppen.set(schluessel, g)
  }
  /** Je Stueck (Dokument bzw. Artefakt): mit Preis zaehlen, ohne Preis als „ohne Stichprobe" melden. */
  const jeStueck = (schritt: VerbrauchSchritt, art: QuellArt | null, preisArt: QuellArt | null, stueck: number, zusatz: Zusatz = {}) => {
    const einheit = SCHRITTE_JE_ARTEFAKT.has(schritt) ? 'artefakte' : 'dokumente'
    const preis = findePreis(e.preise, schritt, preisArt, einheit)
    if (preis) zaehle(schritt, art, einheit, stueck, stueck, preis, zusatz)
    else lasseAus(schritt, art, 'ohne_stichprobe', stueck)
  }
  /** Warum es fuer einen Schritt keinen Preis je Zeichen gibt, obwohl der Umfang zaehlbar waere. */
  const ohneUmfangspreis = (schritt: VerbrauchSchritt): RueckfallGrund =>
    e.preiseZuKlein.some((p) => p.schritt === schritt && p.einheit === 'zeichen' && p.modell === null) ? 'stichprobe_zu_klein' : 'ohne_umfangspreis'
  /** Artefakte eines Modells (`null` = nicht vermerkt) an einer Quelle. Preise der Reihe nach: je Zeichen fuer das Modell, je Zeichen ueber alle, je Artefakt fuer das Modell, je Artefakt ueber alle. */
  const artefakte = (schritt: VerbrauchSchritt, modell: string | null, anzahl: number, zeichen: number | null, ohneZeichen: RueckfallGrund) => {
    if (anzahl <= 0) return
    if (schritt === 'transformation' && zeichen !== null) {
      const eigen = modell === null ? null : findePreis(e.preise, schritt, null, 'zeichen', modell)
      const preis = eigen ?? findePreis(e.preise, schritt, null, 'zeichen')
      if (preis) return zaehle(schritt, null, 'zeichen', anzahl * zeichen, anzahl, preis, { modell, preisJeModell: eigen !== null, rueckfall: null })
    }
    // Die Bildanalyse hat keinen Textumfang: dort gibt es keinen Rueckfall zu nennen.
    const rueckfall = schritt !== 'transformation' ? undefined : zeichen === null ? ohneZeichen : ohneUmfangspreis(schritt)
    const eigen = modell === null ? null : findePreis(e.preise, schritt, null, 'artefakte', modell)
    if (eigen) zaehle(schritt, null, 'artefakte', anzahl, anzahl, eigen, { modell, preisJeModell: true, rueckfall })
    else jeStueck(schritt, null, null, anzahl, { modell, preisJeModell: false, rueckfall })
  }

  for (const q of e.quellen) {
    const art = quellArtAusName(q.sourceName)
    if (q.hatTranskript) {
      if (istGemessen(q.sourceId, 'extraktion')) lasseAus('extraktion', art, 'schon_gemessen', 1)
      else if (art === 'sonstige') lasseAus('extraktion', art, 'unbekannte_art', 1)
      else if (OHNE_MODELL.has(art)) zaehle('extraktion', art, 'dokumente', 1, 1, null)
      else {
        const einheit = art === 'pdf' && q.seiten !== null && q.seiten > 0 ? 'seiten' : art === 'aufnahme' && q.sekunden !== null && q.sekunden > 0 ? 'sekunden' : null
        const preis = einheit === null ? null : findePreis(e.preise, 'extraktion', null, einheit)
        const menge = einheit === 'seiten' ? q.seiten : einheit === 'sekunden' ? q.sekunden : null
        // Aufnahme ohne gespeicherte Dauer: Sekunden aus der Laenge des Transkripts, sonst je Dokument mit Grund.
        const abgeleitet = einheit === null && art === 'aufnahme' ? dauerAusTranskript(q, e.preise, e.dauer) : null
        if (einheit !== null && preis !== null && menge !== null) zaehle('extraktion', art, einheit, menge, 1, preis)
        else if (abgeleitet !== null && 'sekunden' in abgeleitet) zaehle('extraktion', art, 'sekunden', abgeleitet.sekunden, 1, abgeleitet.preis, { mengeAus: 'transkriptlaenge' })
        else jeStueck('extraktion', art, art, 1, abgeleitet === null ? {} : { rueckfall: abgeleitet.grund })
      }
    }
    if (q.transformationen > 0) {
      // Ein Bild geht mit der Vorlage direkt an die Bildanalyse; seine Transformation IST dieser Schritt.
      const schritt: VerbrauchSchritt = art === 'bild' ? 'bildanalyse' : 'transformation'
      if (istGemessen(q.sourceId, schritt)) {
        lasseAus(schritt, null, 'schon_gemessen', q.transformationen)
        continue
      }
      const zeichen = q.transkriptZeichen !== null && q.transkriptZeichen > 0 ? q.transkriptZeichen : null
      const jeModell = new Map<string, number>()
      for (const m of q.transformationsModelle.slice(0, q.transformationen)) jeModell.set(m, (jeModell.get(m) ?? 0) + 1)
      const grund = q.transkriptGrund ?? 'umfang_unbekannt'
      for (const [modell, anzahl] of jeModell) artefakte(schritt, modell, anzahl, zeichen, grund)
      artefakte(schritt, null, q.transformationen - Math.min(q.transformationsModelle.length, q.transformationen), zeichen, grund)
    }
  }
  for (const fileId of new Set(e.ingestiert)) {
    if (istGemessen(fileId, 'einbettung')) {
      lasseAus('einbettung', null, 'schon_gemessen', 1)
      continue
    }
    const zeichen = e.indexZeichen.get(fileId) ?? null
    const preis = zeichen === null ? null : findePreis(e.preise, 'einbettung', null, 'zeichen')
    if (zeichen !== null && preis !== null) zaehle('einbettung', null, 'zeichen', zeichen, 1, preis, { rueckfall: null })
    else jeStueck('einbettung', null, null, 1, { rueckfall: zeichen === null ? (e.indexGrund ?? 'umfang_unbekannt') : ohneUmfangspreis('einbettung') })
  }
  for (const schritt of NICHT_AUSZAEHLBAR) auslass.set(`${schritt}||nicht_auszaehlbar`, { schritt, art: null, dokumente: null, grund: 'nicht_auszaehlbar' })

  const posten = [...gruppen.values()].map((g): HochrechnungPosten => ({
    ...g, kostenUsd: g.preis === null ? 0 : rundeUsd(g.menge * g.preis.preisUsd),
    energieWh: g.preis === null ? 0 : rundeWh(g.menge * energieWhJeEinheit(g.einheit, g.preis.energieWhJeEinheit)),
  }))
  return { posten, ausgelassen: [...auslass.values()] }
}
