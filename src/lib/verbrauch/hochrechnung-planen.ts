/**
 * @fileoverview Altbestand auszaehlen und hochrechnen (Welle K5). Rein, ohne
 * Datenbank.
 *
 * Geschaetzt wird ein Schritt fuer eine Quelle nur, wenn er nachweislich
 * stattgefunden hat (Artefakt vorhanden) UND es fuer Quelle und Schritt keinen
 * gemessenen Eintrag gibt. Der Preis ist der genaueste, den die Daten tragen:
 * je Seite bzw. Sekunde, wenn die Menge an der Quelle gespeichert ist, sonst je
 * Stueck (Dokument bzw. Artefakt, siehe `STUECK_BEDEUTUNG`). Ohne Stichprobe gibt es keine Schaetzung — der Teil wird gezaehlt
 * und mit Grund gemeldet.
 */

import { kodiereQuellKennung } from '@/lib/secretary/korrelation'
import { SCHRITTE_JE_ARTEFAKT, findePreis, type EinheitsPreis } from './einheitspreise'
import type { VerbrauchSchritt } from './erschliessung-typen'
import { quellArtAusName, rundeUsd, type AuslassGrund, type HochrechnungEinheit, type QuellArt } from './hochrechnung-typen'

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
}

export interface HochrechnungEingabe {
  quellen: ReadonlyArray<QuellBestand>
  /** `fileId` der ingestierten Dokumente (Meta-Dokumente des Index). */
  ingestiert: ReadonlyArray<string>
  /** Gemessen: Schluessel aus `gemessenSchluessel(sourceItemId, schritt)`. */
  gemessen: ReadonlySet<string>
  preise: ReadonlyArray<EinheitsPreis>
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
  ohneModell: boolean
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

export function gemessenSchluessel(sourceItemId: string, schritt: VerbrauchSchritt): string {
  return `${sourceItemId}\u0000${schritt}`
}

/** Wege ohne Modell: Extraktion kostet dort nichts und wird als 0 festgehalten, nicht uebergangen. */
const OHNE_MODELL: ReadonlySet<QuellArt> = new Set<QuellArt>(['office', 'text'])
/** Schritte, deren Ergebnis am Bestand nicht zaehlbar ist, ohne Inhalte zu lesen. */
const NICHT_AUSZAEHLBAR: ReadonlyArray<VerbrauchSchritt> = ['uebersetzung', 'cover', 'beziehungen', 'ueberschneidung']

interface Gruppe { schritt: VerbrauchSchritt; art: QuellArt | null; einheit: HochrechnungEinheit; dokumente: number; menge: number; preis: EinheitsPreis | null; ohneModell: boolean }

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
  const zaehle = (schritt: VerbrauchSchritt, art: QuellArt | null, einheit: HochrechnungEinheit, menge: number, dokumente: number, preis: EinheitsPreis | null) => {
    const schluessel = `${schritt}|${art ?? ''}|${einheit}`
    const g = gruppen.get(schluessel) ?? { schritt, art, einheit, dokumente: 0, menge: 0, preis, ohneModell: preis === null }
    g.dokumente += dokumente
    g.menge += menge
    gruppen.set(schluessel, g)
  }
  /** Je Stueck (Dokument bzw. Artefakt): mit Preis zaehlen, ohne Preis als „ohne Stichprobe" melden. */
  const jeStueck = (schritt: VerbrauchSchritt, art: QuellArt | null, preisArt: QuellArt | null, stueck: number) => {
    const einheit = SCHRITTE_JE_ARTEFAKT.has(schritt) ? 'artefakte' : 'dokumente'
    const preis = findePreis(e.preise, schritt, preisArt, einheit)
    if (preis) zaehle(schritt, art, einheit, stueck, stueck, preis)
    else lasseAus(schritt, art, 'ohne_stichprobe', stueck)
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
        if (einheit !== null && preis !== null && menge !== null) zaehle('extraktion', art, einheit, menge, 1, preis)
        else jeStueck('extraktion', art, art, 1)
      }
    }
    if (q.transformationen > 0) {
      // Ein Bild geht mit der Vorlage direkt an die Bildanalyse; seine Transformation IST dieser Schritt.
      const schritt: VerbrauchSchritt = art === 'bild' ? 'bildanalyse' : 'transformation'
      if (istGemessen(q.sourceId, schritt)) lasseAus(schritt, null, 'schon_gemessen', q.transformationen)
      else jeStueck(schritt, null, null, q.transformationen)
    }
  }
  for (const fileId of new Set(e.ingestiert)) {
    if (istGemessen(fileId, 'einbettung')) lasseAus('einbettung', null, 'schon_gemessen', 1)
    else jeStueck('einbettung', null, null, 1)
  }
  for (const schritt of NICHT_AUSZAEHLBAR) auslass.set(`${schritt}||nicht_auszaehlbar`, { schritt, art: null, dokumente: null, grund: 'nicht_auszaehlbar' })

  const posten = [...gruppen.values()].map((g): HochrechnungPosten => ({
    schritt: g.schritt, art: g.art, einheit: g.einheit, dokumente: g.dokumente, menge: g.menge, preis: g.preis,
    kostenUsd: g.preis === null ? 0 : rundeUsd(g.menge * g.preis.preisUsd), ohneModell: g.ohneModell,
  }))
  return { posten, ausgelassen: [...auslass.values()] }
}
