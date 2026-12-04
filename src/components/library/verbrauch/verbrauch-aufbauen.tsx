'use client'

/**
 * Reiter „Aufbauen im Einzelnen": eine Zeile je Schritt der Erschliessung —
 * Schritt, Menge, Kosten — in Alltagssprache. Nur Zahlen; welche Dokumente
 * und welche Modelle dahinterstehen, zeigt diese Seite nicht.
 *
 * Gemessen ist, was seit Beginn der Messung aufgebaut wurde. Aelteres steht
 * nur da, wenn es hochgerechnet wurde — dann mit „≈" (Welle K5). Die Spalte
 * „Menge" nennt gemessene und hochgerechnete Mengen zusammen
 * (`oeffentlich-menge.ts`). Unter jedem Betrag steht die Energie als obere
 * Grenze (`oeffentlich-energie.ts`, Owner-Entscheid 01.12.2026).
 */

import { useTranslation } from '@ks/i18n/react'
import { WH_PRO_SEITE } from '@/lib/verbrauch/energie'
import { zahl } from '@/lib/verbrauch/format'
import { energieAnzeige } from '@/lib/verbrauch/oeffentlich-energie'
import { WH_PRO_1000_TOKENS } from '@/lib/verbrauch/rechnen'
import { gesamtMenge, schrittMenge } from '@/lib/verbrauch/oeffentlich-menge'
import { kostenAnzeigeMitSchaetzung } from '@/lib/verbrauch/oeffentlich-schaetzung'
import { useAufbauen, type VerbrauchQuelle } from './use-verbrauch'
import { AufbauenHinweise, VerbrauchLaden } from './verbrauch-hinweise'
import { energieText, kostenText, mengeText } from './verbrauch-texte'

export function VerbrauchAufbauen({ quelle }: { quelle: VerbrauchQuelle }) {
  const { t, locale } = useTranslation()
  const { library, aufbauen } = useAufbauen(quelle)
  const fehler = library.error ?? aufbauen.error
  const a = aufbauen.data
  if (fehler || !a) return <VerbrauchLaden fehler={fehler} laedt />

  const gesamt = kostenAnzeigeMitSchaetzung(a.gesamt, a.abgeschnitten)
  const zeilen = a.schritte.map((s) => ({ ...s, kosten: kostenAnzeigeMitSchaetzung(s, a.abgeschnitten), energie: energieText(energieAnzeige(s, a.abgeschnitten), t, locale) }))
  const gesamtEnergie = energieText(energieAnzeige(a.gesamt, a.abgeschnitten), t, locale)
  const mindestens = gesamt.mindestens || zeilen.some((z) => z.kosten.mindestens)
  const teilOhnePreis = gesamt.teilOhnePreis === true || zeilen.some((z) => z.kosten.teilOhnePreis === true)

  return (
    <>
      <h2 className="mt-8 text-xl font-semibold tracking-tight">{t('verbrauch.aufbauenTitel')}</h2>
      <p className="mt-2 max-w-2xl text-sm text-neutral-500">{t('verbrauch.aufbauenIntro')}</p>

      <AufbauenHinweise antwort={a} mindestens={mindestens} teilOhnePreis={teilOhnePreis} />

      {(a.von !== null || a.hochrechnungVom !== null) && (
        <section className="mt-6 overflow-hidden rounded-xl border border-neutral-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-left text-xs uppercase tracking-wide text-neutral-500">
                  <th className="px-5 py-2 font-medium">{t('verbrauch.spalteSchritt')}</th>
                  <th className="px-5 py-2 font-medium">{t('verbrauch.spalteMenge')}</th>
                  <th className="px-5 py-2 text-right font-medium">{t('verbrauch.kosten')}<span className="block font-normal normal-case">{t('verbrauch.energie')}</span></th>
                </tr>
              </thead>
              <tbody>
                {zeilen.map((z) => (
                  <tr key={z.schritt} className="border-b border-neutral-100" data-verbrauch-schritt={z.schritt}>
                    <td className="px-5 py-3 font-medium">{t(`verbrauch.schritt.${z.schritt}`)}</td>
                    <td className="px-5 py-3 text-neutral-600">{mengeText(schrittMenge(z.schritt, z), t, locale)}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-right tabular-nums">
                      {kostenText(z.kosten, t, locale)}
                      {z.energie !== null && <span className="block text-xs font-normal text-neutral-500" data-verbrauch-energie>{z.energie}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-neutral-50 font-semibold" data-verbrauch-summe>
                  <td className="px-5 py-3">{t('verbrauch.summe')}</td>
                  <td className="px-5 py-3 font-normal text-neutral-600">{/* Nur, was ueber die Schritte dasselbe meint; sonst leer — ein Strich saehe nach „unbekannt" aus. */}
                    {gesamtMenge(a).length > 0 ? mengeText(gesamtMenge(a), t, locale) : ''}</td>
                  <td className="whitespace-nowrap px-5 py-3 text-right tabular-nums">
                    {kostenText(gesamt, t, locale)}
                    {gesamtEnergie !== null && <span className="block text-xs font-normal text-neutral-500" data-verbrauch-energie>{gesamtEnergie}</span>}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="border-t border-neutral-200 px-5 py-3 text-xs leading-relaxed text-neutral-500">{t('verbrauch.rundungHinweis')} {t('verbrauch.energieErklaerung', { token: zahl(WH_PRO_1000_TOKENS, locale), seite: zahl(WH_PRO_SEITE, locale) })}</p>
        </section>
      )}
    </>
  )
}
