'use client'

/**
 * Reiter „Überblick": drei Kacheln — Aufbauen (einmalig, alles Gemessene),
 * Fragen (laufender Monat), Aufbewahren (noch nicht erfasst) —, darunter der
 * Vergleich der beiden bekannten Betraege und „So rechnen wir".
 *
 * „Aufbauen" deckt nur ab, was seit Beginn der Messung gebaut wurde; die
 * Kachel und der Hinweis darunter sagen das. „Aufbewahren" zeigt bewusst
 * keine Zahl und keine 0.
 */

import { useTranslation } from '@ks/i18n/react'
import { aktuellerMonat } from '@/lib/verbrauch/rechnen'
import { monatsName, zahl } from '@/lib/verbrauch/format'
import { datumLang, fragenKostenStatus, kostenAnzeige } from '@/lib/verbrauch/oeffentlich-format'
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
  const aufbauKosten = kostenAnzeige(a.gesamt.kostenEur, a.gesamt.kostenStatus, a.abgeschnitten)
  const fragenKosten = kostenAnzeige(f.summen.kostenEur, fragenKostenStatus(f.summen), f.abgeschnitten)
  const aufbauHinweis = a.von === null
    ? t('verbrauch.nichtGemessen')
    : aufbauKosten.art === 'keinKurs'
      ? t('verbrauch.kostenFehlen')
      : t('verbrauch.aufbauenHinweis', { datum: datumLang(a.von, locale) })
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
      {a.von !== null && <AufbauenHinweise antwort={a} mindestens={aufbauKosten.mindestens || fragenKosten.mindestens} />}

      {a.von !== null && aufbauKosten.art === 'betrag' && aufbauKosten.eur !== null && fragenKosten.art === 'betrag' && fragenKosten.eur !== null && (
        <VerbrauchVergleich
          aufbauen={{ label: t('verbrauch.vergleichAufbauen', { datum: datumLang(a.von, locale) }), betrag: kostenText(aufbauKosten, t, locale), eur: aufbauKosten.eur }}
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
