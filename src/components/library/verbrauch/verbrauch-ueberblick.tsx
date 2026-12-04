'use client'

/**
 * Reiter „Überblick": drei Kacheln — Aufbauen (einmalig, alles Gemessene),
 * Fragen (laufender Monat), Aufbewahren (Anteil an den Monatskosten, Welle K6)
 * —, darunter „Ein Jahr im Vergleich" und „So rechnen wir".
 *
 * „Aufbauen" ist gemessen, was seit Beginn der Messung gebaut wurde; Aelteres
 * steht nur als Schaetzung dabei (mit „≈", Welle K5). Kachel und Hinweis
 * darunter sagen, was davon gilt. „Aufbewahren" zeigt einen Betrag nur, wenn
 * fuer den Monat ein Beleg UND eine Messung der Groessen vorliegen — sonst den
 * Zustand, nie eine 0. Der Jahresvergleich mit Balken erscheint nur, wenn alle
 * drei Teile bekannt sind; bis dahin bleibt der Vergleich der beiden Monatswerte.
 *
 * Energie (Owner-Entscheid 01.12.2026): neben den Betraegen von Aufbauen und
 * Fragen als obere Grenze; fuers Aufbewahren gibt es keine Angabe — das steht
 * ausdruecklich da, keine 0.
 */

import { useTranslation } from '@ks/i18n/react'
import { WH_PRO_SEITE } from '@/lib/verbrauch/energie'
import { WH_PRO_1000_TOKENS, aktuellerMonat } from '@/lib/verbrauch/rechnen'
import { energie, energieVergleich, monatsName, zahl } from '@/lib/verbrauch/format'
import { energieAnzeige } from '@/lib/verbrauch/oeffentlich-energie'
import { datumLang, fragenKostenStatus, kostenAnzeige } from '@/lib/verbrauch/oeffentlich-format'
import type { AufbewahrenAntwort } from '@/lib/verbrauch/oeffentlich-aufbewahren'
import { aufbewahrenAnzeige, jahrVergleich } from '@/lib/verbrauch/oeffentlich-jahr'
import { anteilProzent, kostenAnzeigeMitSchaetzung } from '@/lib/verbrauch/oeffentlich-schaetzung'
import { useAufbauen, useAufbewahren, useVerbrauch, type VerbrauchQuelle } from './use-verbrauch'
import { AufbauenHinweise, VerbrauchLaden } from './verbrauch-hinweise'
import { VerbrauchJahr } from './verbrauch-jahr'
import { VerbrauchKachel } from './verbrauch-kachel'
import { energieText, kostenText } from './verbrauch-texte'
import { VerbrauchVergleich } from './verbrauch-vergleich'

/** Warum die Kachel „Aufbewahren" einen Betrag zeigt — oder keinen. */
const AUFBEWAHREN_HINWEIS: Record<AufbewahrenAntwort['zustand'], string> = {
  verteilt: 'verbrauch.aufbewahrenVerteilt',
  kein_beleg: 'verbrauch.aufbewahrenKeinBeleg',
  kein_schnappschuss: 'verbrauch.aufbewahrenNichtGemessen',
  // Fuer Besucher dasselbe wie „nicht gemessen": Eine Messung, der Sammlungen fehlen, ist keine.
  schnappschuss_unvollstaendig: 'verbrauch.aufbewahrenNichtGemessen',
  nicht_im_schnappschuss: 'verbrauch.aufbewahrenNichtGemessen',
  nichts_belegt: 'verbrauch.aufbewahrenNichtsBelegt',
}

export function VerbrauchUeberblick({ quelle }: { quelle: VerbrauchQuelle }) {
  const { t, locale } = useTranslation()
  const monat = aktuellerMonat()
  const { library, verbrauch } = useVerbrauch(quelle, monat, 'all')
  const { aufbauen } = useAufbauen(quelle)
  const { aufbewahren } = useAufbewahren(quelle)
  const fehler = library.error ?? aufbauen.error ?? verbrauch.error ?? aufbewahren.error
  const a = aufbauen.data
  const f = verbrauch.data
  const h = aufbewahren.data
  if (fehler || !a || !f || !h) return <VerbrauchLaden fehler={fehler} laedt />

  const monatText = monatsName(monat, locale)
  const aufbauKosten = kostenAnzeigeMitSchaetzung(a.gesamt, a.abgeschnitten)
  const geschaetzt = a.hochrechnungVom !== null
  const anteil = anteilProzent(a.gesamt.gemessenAnteil)
  const fragenKosten = kostenAnzeige(f.summen.kostenEur, fragenKostenStatus(f.summen), f.abgeschnitten)
  const aufbauHinweis = a.von === null && !geschaetzt
    ? t('verbrauch.nichtGemessen')
    : aufbauKosten.art === 'keinKurs'
      ? t('verbrauch.kostenFehlen')
      : geschaetzt
        ? (anteil === null ? t('verbrauch.geschaetztKurz') : t(a.gesamt.gemessenAnteilMindestens ? 'verbrauch.aufbauenHinweisGeschaetztMindestens' : 'verbrauch.aufbauenHinweisGeschaetzt', { anteil }))
        : a.von === null ? t('verbrauch.nichtGemessen') : t('verbrauch.aufbauenHinweis', { datum: datumLang(a.von, locale) })
  const vergleichLabel = geschaetzt || a.von === null
    ? t('verbrauch.vergleichAufbauenGeschaetzt')
    : t('verbrauch.vergleichAufbauen', { datum: datumLang(a.von, locale) })
  const fragenHinweis = fragenKosten.art === 'leer'
    ? t('verbrauch.leer')
    : fragenKosten.art === 'keinKurs'
      ? t('verbrauch.kostenFehlen')
      : t('verbrauch.fragenMonatHinweis', { anzahl: zahl(f.summen.fragen, locale) })
  const haltung = aufbewahrenAnzeige(h)
  // Energie des Aufbauens mit Alltagsvergleich wie bei den Fragen; ohne Wert nur, was bekannt ist.
  const aufbauEnergie = energieAnzeige(a.gesamt, a.abgeschnitten)
  const aufbauEnergieText = energieText(aufbauEnergie, t, locale)
  const vergleich = aufbauEnergie.art === 'wert' ? energieVergleich(aufbauEnergie.wh) : null
  const vergleichText = !vergleich ? null : vergleich.art === 'auto' ? t('verbrauch.energieAuto', { km: zahl(vergleich.km, locale) }) : t('verbrauch.energieLampe', { stunden: zahl(vergleich.stunden, locale) })
  const aufbauZusatz = aufbauEnergieText === null ? undefined : [t('verbrauch.energieZeile', { wert: aufbauEnergieText }), vergleichText].filter(Boolean).join(' · ')
  const fragenZusatz = f.summen.energieWh > 0 ? t('verbrauch.energieZeile', { wert: energie(f.summen.energieWh, locale) }) : undefined
  const jahrVollstaendig = jahrVergleich(aufbauKosten, h.jahr).vollstaendig

  return (
    <>
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <VerbrauchKachel label={t('verbrauch.aufbauen')} wert={kostenText(aufbauKosten, t, locale)} hinweis={aufbauHinweis} zusatz={aufbauZusatz} />
        <VerbrauchKachel label={t('verbrauch.fragenMonat', { monat: monatText })} wert={kostenText(fragenKosten, t, locale)} hinweis={fragenHinweis} zusatz={fragenZusatz} />
        <VerbrauchKachel label={t('verbrauch.aufbewahren')} wert={haltung ? kostenText(haltung, t, locale) : '–'} hinweis={t(AUFBEWAHREN_HINWEIS[h.zustand], { monat: monatText })} zusatz={t('verbrauch.energieAufbewahrenKeine')} />
      </div>

      {/* Ohne Messung sagt es schon die Kachel; der Kasten darunter waere dieselbe Meldung ein zweites Mal. */}
      {(a.von !== null || geschaetzt) && <AufbauenHinweise antwort={a} mindestens={aufbauKosten.mindestens || fragenKosten.mindestens} teilOhnePreis={aufbauKosten.teilOhnePreis === true} />}

      {/* Der Vergleich zweier Monatswerte entfaellt, sobald der Jahresvergleich mit Balken steht. */}
      {!jahrVollstaendig && (a.von !== null || geschaetzt) && aufbauKosten.art === 'betrag' && aufbauKosten.eur !== null && fragenKosten.art === 'betrag' && fragenKosten.eur !== null && (
        <VerbrauchVergleich
          aufbauen={{ label: vergleichLabel, betrag: kostenText(aufbauKosten, t, locale), eur: aufbauKosten.eur }}
          fragen={{ label: t('verbrauch.vergleichFragen', { monat: monatText }), betrag: kostenText(fragenKosten, t, locale), eur: fragenKosten.eur }}
        />
      )}

      <VerbrauchJahr aufbauen={aufbauKosten} jahr={h.jahr} />

      <section className="mt-6 rounded-xl bg-neutral-100 p-5">
        <h2 className="text-sm font-semibold">{t('verbrauch.rechnenTitel')}</h2>
        <p className="mt-2 text-sm leading-relaxed text-neutral-500">{t('verbrauch.rechnenArchivText')}</p>
        <p className="mt-2 text-sm leading-relaxed text-neutral-500" data-verbrauch-energie-erklaerung>{t('verbrauch.energieErklaerung', { token: zahl(WH_PRO_1000_TOKENS, locale), seite: zahl(WH_PRO_SEITE, locale) })}</p>
      </section>
    </>
  )
}
