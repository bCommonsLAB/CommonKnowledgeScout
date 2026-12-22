'use client'

/**
 * Frage an EIN Dokument (Owner 22.12.2026): die Fragebox steht am unteren Rand der
 * Detailansicht, die Antwort oeffnet sich darueber und kommt nur aus diesem Dokument
 * (`fileId` als Filter des Chat-Streams).
 *
 * Eigene Sitzung, bewusst NICHT die geteilte der Startseite und des Story-Modus
 * (`useStorySitzungId`): Sonst staende die Frage zum Dokument danach als juengste
 * Frage auf der Startseite. Rueckfragen haengen am Verlauf dieser Box; das X beginnt neu.
 * Zitatmarken entfallen — sie zeigten alle auf dasselbe Dokument; dafuer stehen die
 * Seiten der zitierten Stellen unter der Antwort.
 */

import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button } from '@ks/ui'
import type { InstanceApi } from '@ks/api-client'
import { ohneZitatmarken } from '@ks/util'
import { useTranslation } from '@ks/i18n/react'
import { AntwortText } from './antwort-text'
import { StoryEingabeInline } from './story-eingabe-inline'
import { StoryKonversation } from './story-konversation'
import type { AnfrageRahmen, Nachricht, Perspektive } from './types'
import { useStoryStream } from './use-story-stream'
import { paare } from './verlauf'

export interface DokumentFrageProps {
  libraryId: string
  /** Das Dokument; bei einem anderen Dokument mit neuem `key` montieren. */
  fileId: string
  instanz: InstanceApi
  isSignedIn: boolean
  perspektive: Perspektive
  maxZeichen?: number
  maxZeichenHinweis?: string
  /** Unter der Antwort, z. B. KI-Hinweis des Gastgebers. */
  fuss?: (antwort: Nachricht) => ReactNode
}

/** Seiten der zitierten Stellen, aufsteigend und ohne Doppelte. */
export function zitierteSeiten(antwort: Nachricht): number[] {
  const seiten = (antwort.belege ?? []).flatMap((b) => b.passages ?? []).flatMap((p) => (typeof p.page === 'number' ? [p.page] : []))
  return [...new Set(seiten)].sort((a, b) => a - b)
}

export function DokumentFrage(p: DokumentFrageProps) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const [nachrichten, setNachrichten] = useState<Nachricht[]>([])
  const [chatId, setChatId] = useState<string | null>(null)
  const [fehler, setFehler] = useState<{ text: string; detail?: string } | null>(null)
  const onFehler = useCallback((meldung: string, detail?: string) => setFehler({ text: meldung, detail }), [])
  const rahmen = useMemo<AnfrageRahmen>(
    () => ({ perspektive: p.perspektive, antwortLaenge: 'mittel', filter: { fileId: [p.fileId] }, chatId }),
    [p.perspektive, p.fileId, chatId],
  )
  const { laeuft, schritte, frageSenden } = useStoryStream({
    libraryId: p.libraryId, instanz: p.instanz, isSignedIn: p.isSignedIn, rahmen,
    nachrichten, setNachrichten, onSitzung: setChatId, onFehler,
    maxZeichen: p.maxZeichen, maxZeichenHinweis: p.maxZeichenHinweis,
  })
  // Sichtbar ist nur das juengste Paar, wie auf der Startseite.
  const paar = useMemo(() => paare(nachrichten).at(-1), [nachrichten])

  const senden = (frage: string) => {
    const f = frage.trim()
    if (!f || laeuft) return
    setFehler(null)
    setText('')
    void frageSenden(f)
  }
  const schliessen = () => {
    setNachrichten([])
    setChatId(null)
    setFehler(null)
  }

  const seitenZeile = (a: Nachricht) => {
    const seiten = zitierteSeiten(a)
    return (
      <>
        {seiten.length > 0 && <p className="mt-3 text-xs text-muted-foreground" data-dokument-frage-seiten>{t('story.dokumentFrage.seiten', { seiten: seiten.join(', ') })}</p>}
        {p.fuss?.(a)}
      </>
    )
  }

  return (
    <div className="relative shrink-0 border-t bg-background px-3 pt-2 shadow-[0_-4px_16px_rgba(0,0,0,0.08)] pb-[max(0.5rem,env(safe-area-inset-bottom))]" data-dokument-frage>
      {(paar || fehler) && (
        <section className="absolute inset-x-0 bottom-full max-h-[65vh] overflow-y-auto rounded-t-2xl border-t bg-background p-4 shadow-[0_-8px_24px_rgba(0,0,0,0.18)]" aria-live="polite" data-dokument-frage-antwort>
          <div className="mb-3 flex items-start justify-between gap-3">
            <h3 className="min-w-0 break-words pt-2 text-base font-semibold leading-snug">
              {paar ? t('website.story.antwortAuf', { frage: paar.frage.text }) : t('story.dokumentFrage.platzhalter')}
            </h3>
            {!laeuft && (
              <Button type="button" variant="ghost" size="sm" className="h-11 w-11 shrink-0 p-0" title={t('website.story.antwortSchliessen')} aria-label={t('website.story.antwortSchliessen')} onClick={schliessen} data-dokument-frage-schliessen>
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            )}
          </div>
          {/* Ohne Bild-Spalte neben der Antwort: volle Lesebreite. */}
          <div className="[&_[data-antwort]>div:first-child]:hidden [&_[data-antwort-laeuft]>div:first-child]:hidden">
            <StoryKonversation
              paare={paar ? [paar] : []}
              laeuft={laeuft}
              schritte={schritte}
              fehler={fehler?.text ?? null}
              fehlerDetail={fehler?.detail ?? null}
              onFrage={senden}
              ohneFrage
              quellenPlakette={() => t('story.dokumentFrage.nurDokument')}
              antwortDarstellung={(a) => <AntwortText text={ohneZitatmarken(a.text)} className="prose prose-sm max-w-none dark:prose-invert" />}
              fuss={seitenZeile}
            />
          </div>
        </section>
      )}
      <StoryEingabeInline text={text} setText={setText} onSenden={() => senden(text)} laeuft={laeuft} placeholder={t('story.dokumentFrage.platzhalter')} />
    </div>
  )
}
