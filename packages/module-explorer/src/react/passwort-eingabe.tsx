'use client'

/**
 * Eingabeseite einer oeffentlichen Library mit Besucher-Passwort.
 *
 * Der Server prueft und setzt das Zugangs-Cookie; hier steht nur das Formular.
 * Danach laedt der Aufrufer die Library neu (`onZugang`).
 */

import * as React from 'react'
import { Loader2, Lock } from 'lucide-react'
import type { InstanceApi } from '@ks/api-client'
import { Button, Input } from '@ks/ui'
import { useTranslation } from '@ks/i18n/react'
import { postZugang, type ZugangErgebnis } from './explorer-access'
import type { ExplorerLibraryPayload } from './types'

interface PasswortEingabeProps {
  library: ExplorerLibraryPayload
  slug: string
  instanz: InstanceApi
  onZugang: () => void
}

type Fehler = Exclude<ZugangErgebnis, { art: 'offen' }>

export function PasswortEingabe({ library, slug, instanz, onZugang }: PasswortEingabeProps) {
  const { t } = useTranslation()
  const [passwort, setPasswort] = React.useState('')
  const [laeuft, setLaeuft] = React.useState(false)
  const [fehler, setFehler] = React.useState<Fehler | null>(null)
  const feldId = React.useId()

  function fehlerText(f: Fehler): string {
    switch (f.art) {
      case 'falsch': return t('explore.passwortFalsch')
      case 'warten': return t('explore.passwortWarten', { minuten: Math.max(1, Math.ceil(f.sekunden / 60)) })
      case 'kein_passwort': return t('explore.passwortFehlt')
      case 'fehler': return t('explore.passwortFehler')
      default: {
        const unbekannt: never = f
        throw new Error(`Unbekanntes Ergebnis der Passwort-Pruefung: ${JSON.stringify(unbekannt)}`)
      }
    }
  }

  async function absenden(ereignis: React.FormEvent) {
    ereignis.preventDefault()
    if (laeuft || passwort === '') return
    setLaeuft(true)
    setFehler(null)
    const ergebnis = await postZugang(slug, passwort, instanz)
    if (ergebnis.art === 'offen') {
      onZugang()
      return
    }
    setFehler(ergebnis)
    setLaeuft(false)
  }

  const akzent = library.siteTheme?.accent
  return (
    <main className="flex min-h-[70vh] items-center justify-center px-4 py-10">
      <form onSubmit={absenden} className="w-full max-w-sm space-y-5 rounded-xl border bg-card p-6 shadow-sm">
        <div className="space-y-2">
          <Lock className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          <h1 className="text-xl font-semibold">{library.label}</h1>
          <p className="text-sm text-muted-foreground">{t('explore.passwortHinweis')}</p>
        </div>
        <div className="space-y-2">
          <label htmlFor={feldId} className="text-sm font-medium">{t('explore.passwort')}</label>
          <Input
            id={feldId}
            type="password"
            autoComplete="current-password"
            autoFocus
            value={passwort}
            onChange={(e) => setPasswort(e.target.value)}
            aria-invalid={fehler !== null}
            aria-describedby={fehler ? `${feldId}-fehler` : undefined}
          />
          {fehler && <p id={`${feldId}-fehler`} role="alert" className="text-sm text-destructive">{fehlerText(fehler)}</p>}
        </div>
        <Button
          type="submit"
          className="w-full"
          disabled={laeuft || passwort === ''}
          style={akzent ? { backgroundColor: akzent, color: library.siteTheme?.accentText ?? '#ffffff' } : undefined}
        >
          {laeuft && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
          {t('explore.passwortOeffnen')}
        </Button>
      </form>
    </main>
  )
}
