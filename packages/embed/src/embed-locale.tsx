'use client'

/**
 * Die Sprache der Oberflaeche aus der Prop, vor dem ersten Zeichnen.
 *
 * In der App ermittelt `LocaleProvider` die Sprache aus URL, Cookie und
 * Browser. Im Embed gehoeren URL und Cookies der fremden Seite — die Sprache
 * kommt deshalb ausdruecklich als Prop und wird nur in den eigenen Speicher
 * gespiegelt (`useApplyLocale`, kein Cookie, kein Neuladen).
 *
 * Das Embed-Buendel traegt alle fuenf Woerterbuecher in sich und traegt sie beim
 * Laden ein: Die Anwendung laedt im Browser nur die aktive Sprache nach
 * (`LocaleGate`), das Embed hat kein solches Gate und soll nichts nachladen.
 */

import { useLayoutEffect } from 'react'
import { SUPPORTED_LOCALES, getTranslations, registriereWoerterbuch, type Locale } from '@ks/i18n'
import { useApplyLocale } from '@ks/i18n/react'

for (const sprache of SUPPORTED_LOCALES) registriereWoerterbuch(sprache, getTranslations(sprache))

export function EmbedLocale({ locale }: { locale: Locale }) {
  const anwenden = useApplyLocale()
  useLayoutEffect(() => {
    anwenden(locale)
  }, [anwenden, locale])
  return null
}
