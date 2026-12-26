'use client'

/** Nach dem Absenden: was je Person geschah und wer davon erfaehrt. */

import { AlertCircle, CheckCircle2, Info } from 'lucide-react'
import { useTranslation } from '@ks/i18n/react'
import type { EinladenAntwort, EinladungJePerson } from '@/types/library-einladung'

function Zeichen({ p }: { p: EinladungJePerson }) {
  if (p.ergebnis === 'eingeladen' && p.mailVersendet) return <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" aria-hidden />
  if (p.ergebnis === 'schonDabei' || p.ergebnis === 'schonEingeladen') return <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
  return <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />
}

export function EinladungsErgebnis({ antwort }: { antwort: EinladenAntwort }) {
  const { t } = useTranslation()
  const { personen, werdenInformiert } = antwort
  const eingeladen = personen.some((p) => p.ergebnis === 'eingeladen')
  return (
    <div className="space-y-3 text-sm" role="status">
      <ul className="max-h-80 divide-y overflow-y-auto rounded-md border">
        {personen.map((p, i) => (
          <li key={i} className="flex gap-2 px-3 py-2">
            <Zeichen p={p} />
            <div className="min-w-0">
              <div className="break-all font-medium">{p.email || t('einladung.leer')}</div>
              <div className="text-muted-foreground">
                {t(`einladung.ergebnis.${p.ergebnis}`)}
                {p.ergebnis === 'eingeladen' && !p.mailVersendet ? ` ${t('einladung.mailFehlt')}` : ''}
                {p.ergebnis === 'nichtMoeglich' || p.ergebnis === 'ungueltig' || p.ergebnis === 'fehler' ? ` ${p.grund ?? ''}` : ''}
              </div>
            </div>
          </li>
        ))}
      </ul>
      {eingeladen ? (
        <p>{werdenInformiert === 0 ? t('einladung.informiertKeine') : werdenInformiert === 1 ? t('einladung.informiertEine') : t('einladung.informiert', { anzahl: werdenInformiert })}</p>
      ) : null}
    </div>
  )
}
