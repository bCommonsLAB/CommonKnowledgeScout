'use client'

/**
 * Ein pflegbares Feld: Auswahlliste, bei `neueWerteErlaubt` mit „Anderer Wert“
 * und Eingabefeld. Bewusst das Auswahlfeld des Browsers: Am Handy öffnet es die
 * gewohnte Liste, und es liegt immer über der Detailansicht der Galerie.
 */

import { useState } from 'react'
import { Input, Label } from '@ks/ui'
import { useTranslation } from '@ks/i18n/react'
import type { PflegeFeldStand } from '@/lib/feldpflege/speichern'

/** Kein gültiger Feldwert: Steuerzeichen lehnt der Server ab. */
const ANDERER = '\u0000anderer'
const MAX_LAENGE = 120

interface Props {
  feld: PflegeFeldStand
  wert: string
  gesperrt: boolean
  onChange: (wert: string) => void
}

export function PflegeFeld({ feld, wert, gesperrt, onChange }: Props) {
  const { t } = useTranslation()
  /** Text im Feld für einen eigenen Wert; `null`, solange die Liste gilt. */
  const [eigener, setEigener] = useState<string | null>(null)
  const id = `pflege-${feld.key}`

  if (!feld.aenderbar) {
    return (
      <div className="space-y-1">
        <p className="text-sm font-medium">{feld.label}</p>
        <p className="text-xs text-muted-foreground">{t('gallery.feldpflege.nurDatei')}</p>
      </div>
    )
  }

  // Ein alter Wert, der nicht (mehr) in der Liste steht, bleibt sichtbar und wählbar.
  const fehlt = feld.wert !== '' && !feld.optionen.some((o) => o.wert === feld.wert)

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{feld.label}</Label>
      <select
        id={id}
        value={eigener !== null ? ANDERER : wert}
        disabled={gesperrt}
        onChange={(e) => {
          const neu = e.target.value === ANDERER
          setEigener(neu ? '' : null)
          onChange(neu ? feld.wert : e.target.value)
        }}
        className="h-11 w-full rounded-md border border-input bg-background px-3 text-base ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:h-10 sm:text-sm"
      >
        <option value="">{t('gallery.feldpflege.offen')}</option>
        {fehlt ? <option value={feld.wert}>{feld.wert}</option> : null}
        {feld.optionen.map((o) => <option key={o.wert} value={o.wert}>{o.label}</option>)}
        {feld.neueWerteErlaubt ? <option value={ANDERER}>{t('gallery.feldpflege.anderer')}</option> : null}
      </select>
      {eigener !== null ? (
        <Input
          autoFocus
          value={eigener}
          maxLength={MAX_LAENGE}
          disabled={gesperrt}
          aria-label={t('gallery.feldpflege.neuerWert', { feld: feld.label })}
          placeholder={t('gallery.feldpflege.neuerWert', { feld: feld.label })}
          onChange={(e) => {
            setEigener(e.target.value)
            // Nichts eingetippt heißt „nicht geändert“; zum Leeren gibt es „noch offen“.
            onChange(e.target.value.trim() === '' ? feld.wert : e.target.value)
          }}
          className="h-11 text-base sm:h-10 sm:text-sm"
        />
      ) : null}
    </div>
  )
}
