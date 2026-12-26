'use client'

/** Woerter der Seite „Wer hat Zugriff?“: Speicher, Namen im Satz und Zeitangaben je Sprache. */

import { useTranslation } from '@ks/i18n/react'
import type { SpeicherWort } from '@/types/library-zugriffe'

/** „Annas“, „Anna’s“, „d’Anna“, „de Anna“, „di Anna“: So steht ein Name vor oder nach dem, was ihm gehoert. */
export function wessen(name: string, locale: string): string {
  switch (locale) {
    case 'de': return /[sßxz.]$/i.test(name) ? `${name}’` : `${name}s`
    case 'en': return `${name}’s`
    case 'fr': return /^[aeiouyàâéèêëîïôûh]/i.test(name) ? `d’${name}` : `de ${name}`
    case 'es': return `de ${name}`
    case 'it': return `di ${name}`
    default: throw new Error(`Keine Regel fuer die Sprache "${locale}"`)
  }
}

/** „heute um 9:10 Uhr“: Heute und gestern gelten nach der Uhr der lesenden Person. */
export function wann(iso: string, locale: string, t: Worte['t'], jetzt = new Date()): string {
  const zeitpunkt = new Date(iso)
  const zeit = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(zeitpunkt).replace(/^0(?=\d)/, '')
  const gestern = new Date(jetzt)
  gestern.setDate(jetzt.getDate() - 1)
  if (zeitpunkt.toDateString() === jetzt.toDateString()) return t('zugriff.wann.heute', { zeit })
  if (zeitpunkt.toDateString() === gestern.toDateString()) return t('zugriff.wann.gestern', { zeit })
  return t('zugriff.wann.am', { zeit, datum: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(zeitpunkt) })
}

export interface Worte {
  t: (key: string, params?: Record<string, string | number>) => string
  locale: string
  /** Name im Satz und im Besitz; ohne Namen „N. N.“, damit der Satz stimmt. */
  person: (name: string | null) => { name: string; wessen: string }
  /** Formen des Speichernamens: `im`, `Im`, `der`, `von`, `den` und `speicher` (nur das Wort). */
  speicher: (wort: SpeicherWort) => Record<'im' | 'Im' | 'der' | 'von' | 'den' | 'speicher', string>
  wann: (iso: string) => string
  /** „Dora, Emil und 2 weitere“ */
  aufzaehlung: (namen: string[]) => string
}

const HOECHSTENS = 3

export function useWorte(): Worte {
  const { t, locale } = useTranslation()
  return {
    t, locale,
    person: (name) => ({ name: name ?? 'N. N.', wessen: wessen(name ?? 'N. N.', locale) }),
    speicher: (wort) => {
      const form = (f: string) => t(`zugriff.speicher.${wort}.${f}`)
      return { im: form('im'), Im: form('Im'), der: form('der'), von: form('von'), den: form('den'), speicher: form('name') }
    },
    wann: (iso) => wann(iso, locale, t),
    aufzaehlung: (namen) => {
      const gezeigt = namen.length > HOECHSTENS ? namen.slice(0, HOECHSTENS - 1) : namen
      const rest = namen.length - gezeigt.length
      return new Intl.ListFormat(locale, { type: 'conjunction' }).format([...gezeigt, ...(rest > 0 ? [t('zugriff.hinweis.fremde.weitere', { anzahl: rest })] : [])])
    },
  }
}
