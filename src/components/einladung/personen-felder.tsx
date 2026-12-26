'use client'

/** Eine Zeile je Person; mehrere Adressen auf einmal einfuegen ergibt mehrere Zeilen. */

import { Plus, X } from 'lucide-react'
import { Button, Input } from '@ks/ui'
import { useTranslation } from '@ks/i18n/react'
import { MAX_PERSONEN } from '@/types/library-einladung'
import { fuegeEin, LEERE_ZEILE, zerlegeAdressen, type PersonZeile } from './adressen'

interface Props {
  zeilen: PersonZeile[]
  gesperrt: boolean
  onChange: (zeilen: PersonZeile[]) => void
}

export function PersonenFelder({ zeilen, gesperrt, onChange }: Props) {
  const { t } = useTranslation()
  const setze = (nr: number, teil: Partial<PersonZeile>) => onChange(zeilen.map((z, i) => (i === nr ? { ...z, ...teil } : z)))
  const nummer = (text: string, nr: number) => (zeilen.length > 1 ? `${text} ${nr + 1}` : text)
  const zuViele = zeilen.length > MAX_PERSONEN

  return (
    <fieldset className="space-y-2" disabled={gesperrt}>
      <legend className="text-sm font-medium">{t('einladung.wen')}</legend>
      <ul className="max-h-64 space-y-2 overflow-y-auto p-1">
        {zeilen.map((z, nr) => (
          <li key={nr} className="flex items-start gap-2">
            <div className="grid min-w-0 flex-1 gap-1.5 sm:grid-cols-2">
              <Input
                aria-label={nummer(t('einladung.email'), nr)} placeholder={t('einladung.email')} inputMode="email" autoCapitalize="none" autoComplete="off"
                value={z.email} onChange={(e) => setze(nr, { email: e.target.value })}
                onPaste={(e) => {
                  const neue = zerlegeAdressen(e.clipboardData.getData('text'))
                  // Eine einzelne Adresse fuegt der Browser selbst ein.
                  if (neue.length === 0 || (neue.length === 1 && !neue[0].name)) return
                  e.preventDefault()
                  onChange(fuegeEin(zeilen, nr, neue))
                }}
              />
              <Input aria-label={nummer(t('einladung.name'), nr)} placeholder={t('einladung.name')} maxLength={100} autoComplete="off" value={z.name} onChange={(e) => setze(nr, { name: e.target.value })} />
            </div>
            {zeilen.length > 1 ? (
              <Button type="button" variant="ghost" size="icon" className="shrink-0" aria-label={nummer(t('einladung.zeileWeg'), nr)} title={t('einladung.zeileWeg')} onClick={() => onChange(zeilen.filter((_, i) => i !== nr))}>
                <X className="h-4 w-4" />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <Button type="button" variant="outline" size="sm" disabled={zeilen.length >= MAX_PERSONEN} onClick={() => onChange([...zeilen, LEERE_ZEILE])}>
        <Plus className="mr-1 h-4 w-4" />{t('einladung.nochEine')}
      </Button>
      <p className={zuViele ? 'text-sm text-destructive' : 'text-xs text-muted-foreground'} role={zuViele ? 'alert' : undefined}>
        {zuViele ? t('einladung.zuViele', { anzahl: zeilen.length, max: MAX_PERSONEN }) : t('einladung.wenHinweis')}
      </p>
    </fieldset>
  )
}
