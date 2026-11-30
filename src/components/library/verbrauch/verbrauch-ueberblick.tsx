'use client'

/**
 * Reiter „Überblick": drei Kacheln — Aufbauen (einmalig, alles Gemessene),
 * Fragen (laufender Monat), Aufbewahren (noch nicht erfasst) —, darunter der
 * Vergleich der beiden bekannten Betraege und „So rechnen wir".
 *
 * „Aufbauen" ist gemessen, was seit Beginn der Messung gebaut wurde; Aelteres
 * steht nur als Schaetzung dabei (mit „≈", Welle K5). Kachel und Hinweis
 * darunter sagen, was davon gilt. „Aufbewahren" zeigt bewusst
 * keine Zahl und keine 0.
 */

import { useTranslation } from '@ks/i18n/react'
import { aktuellerMonat } from '@/lib/verbrauch/rechnen'
import { monatsName, zahl } from '@/lib/verbrauch/format'
import { datumLang, fragenKostenStatus, kostenAnzeige } from '@/lib/verbrauch/oeffentlich-format'
import { anteilProzent, kostenAnzeigeMitSchaetzung } from '@/lib/verbrauch/oeffentlich-schaetzung'
import { useAufbauen, useVerbrauch } from './use-verbrauch'
import { AufbauenHinweise, VerbrauchLaden } from './verbrauch-hinweise'
import { VerbrauchKachel } from './verbrauch-kachel'
import { kostenText } from './verbrauch-texte'
import { VerbrauchVergleich } from './verbrauch-vergleich'

export function VerbrauchUeberblick({ slug }: { slug: string }) {
  const { t, locale } = useTranslation()
  const monat = aktuellerMonat()
  const { library, verbrauch } = useVerbrauch(slug, monat, 'all')
  const { aufbauen } = useAufbauen(slug)
  const fehler = library.error ?? aufbauen.error ?? verbrauch.error
  const a = aufbauen.data
  const f = verbrauch.data
  if (fehler || !a || !f) return <VerbrauchLaden fehler={fehler} laedt />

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

  return (
    <>
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <VerbrauchKachel label={t('verbrauch.aufbauen')} wert={kostenText(aufbauKosten, t, locale)} hinweis={aufbauHinweis} />
        <VerbrauchKachel label={t('verbrauch.fragenMonat', { monat: monatText })} wert={kostenText(fragenKosten, t, locale)} hinweis={fragenHinweis} />
        <VerbrauchKachel label={t('verbrauch.aufbewahren')} wert="–" hinweis={t('verbrauch.aufbewahrenHinweis')} />
      </div>

      {/* Ohne Messung sagt es schon die Kachel; der Kasten darunter waere dieselbe Meldung ein zweites Mal. */}
      {(a.von !== null || geschaetzt) && <AufbauenHinweise antwort={a} mindestens={aufbauKosten.mindestens || fragenKosten.mindestens} teilOhnePreis={aufbauKosten.teilOhnePreis === true} />}

      {(a.von !== null || geschaetzt) && aufbauKosten.art === 'betrag' && aufbauKosten.eur !== null && fragenKosten.art === 'betrag' && fragenKosten.eur !== null && (
        <VerbrauchVergleich
          aufbauen={{ label: vergleichLabel, betrag: kostenText(aufbauKosten, t, locale), eur: aufbauKosten.eur }}
          fragen={{ label: t('verbrauch.vergleichFragen', { monat: monatText }), betrag: kostenText(fragenKosten, t, locale), eur: fragenKosten.eur }}
        />
      )}

      <section className="mt-6 rounded-xl bg-neutral-100 p-5">
        <h2 className="text-sm font-semibold">{t('verbrauch.rechnenTitel')}</h2>
        <p className="mt-2 text-sm leading-relaxed text-neutral-500">{t('verbrauch.rechnenArchivText')}</p>
      </section>
    </>
  )
}
