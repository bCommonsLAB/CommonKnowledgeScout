'use client'

/**
 * Hinweise der Verbrauchsseite: Lade- und Fehlerzustand der Reiter sowie die
 * Ehrlichkeits-Hinweise zum Aufbauen — seit wann gemessen wird, ob Aelteres
 * fehlt oder geschaetzt ist („≈", Welle K5), was „mindestens" heisst.
 */

import { useTranslation } from '@ks/i18n/react'
import type { AufbauenAntwort } from '@/lib/verbrauch/oeffentlich-aufbauen'
import { datumLang } from '@/lib/verbrauch/oeffentlich-format'
import { anteilProzent } from '@/lib/verbrauch/oeffentlich-schaetzung'

export function VerbrauchLaden({ fehler, laedt }: { fehler: Error | null; laedt: boolean }) {
  const { t } = useTranslation()
  if (fehler) {
    return (
      <p role="alert" className="mt-6 rounded-lg border border-destructive/20 bg-destructive/10 p-4 text-sm text-destructive">
        {t('verbrauch.fehler')} ({fehler.message})
      </p>
    )
  }
  if (laedt) return <p className="mt-6 text-sm text-neutral-500" role="status">{t('verbrauch.laden')}</p>
  return null
}

/**
 * Was die Zahl „Aufbauen" abdeckt. `mindestens` = der gezeigte Betrag ist eine
 * Untergrenze und braucht die Erklaerung dazu. `teilOhnePreis` = ein Betrag
 * mit „≈" enthaelt einen gemessenen Teil ohne Preis nicht; auch das wird gesagt.
 */
export function AufbauenHinweise({ antwort, mindestens, teilOhnePreis = false }: { antwort: AufbauenAntwort; mindestens: boolean; teilOhnePreis?: boolean }) {
  const { t, locale } = useTranslation()
  const geschaetzt = antwort.hochrechnungVom !== null
  if (antwort.von === null && !geschaetzt) {
    return (
      <p className="mt-6 rounded-xl border border-neutral-200 bg-white p-5 text-sm text-neutral-600" data-verbrauch-nicht-gemessen>
        {t('verbrauch.nichtGemessen')}
      </p>
    )
  }
  const anteil = anteilProzent(antwort.gesamt.gemessenAnteil)
  return (
    <div className="mt-6 space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm leading-relaxed text-amber-900" data-verbrauch-messhinweis>
      {antwort.von === null
        ? <p>{t('verbrauch.nurGeschaetzt')}</p>
        : <p>{t(geschaetzt ? 'verbrauch.messhinweisGeschaetzt' : 'verbrauch.messhinweis', { datum: datumLang(antwort.von, locale) })}</p>}
      {antwort.hochrechnungVom !== null && (
        <p data-verbrauch-schaetzung>
          {t('verbrauch.etwaErklaerung')}
          {anteil !== null && ` ${t(antwort.gesamt.gemessenAnteilMindestens ? 'verbrauch.gemessenAnteilMindestens' : 'verbrauch.gemessenAnteil', { anteil, stand: datumLang(antwort.hochrechnungVom, locale) })}`}
        </p>
      )}
      {mindestens && <p>{t('verbrauch.mindestensErklaerung')}</p>}
      {teilOhnePreis && <p data-verbrauch-teil-ohne-preis>{t('verbrauch.etwaOhnePreis')}</p>}
      {antwort.abgeschnitten && <p>{t('verbrauch.unvollstaendig')}</p>}
      {!antwort.kostenVerfuegbar && <p>{t('verbrauch.kostenFehlen')}</p>}
    </div>
  )
}
