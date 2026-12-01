'use client'

/**
 * Prompt-Info an der Antwort (Owner 02.12.2026, Transparenz): ein i-Symbol hinter der Erklaerung
 * unter den Reitern. Ein Tipp oeffnet ein Fenster mit dem, was fuer DIESE Antwort an das
 * Sprachmodell ging: Anweisungen, Frage und Antwortregeln im Wortlaut. Die Quellen und das fruehere
 * Gespraech sind an ihrer Stelle nur kursiv BENANNT (wie viele) — der Leser soll verstehen, was
 * ans Modell geht; die Quellen selbst findet er an der Antwort.
 *
 * Geladen wird erst beim Oeffnen, ueber die Instanz des Gastgebers
 * (`GET /api/chat/<id>/queries/<queryId>/prompt`). Was der Server nicht zeigen darf oder nicht hat,
 * steht als Klartext da (Antwort aus dem Zwischenspeicher einer anderen Sitzung; kein Text
 * gespeichert); ein Ladefehler ebenso — nie ein leeres Fenster.
 */

import * as React from 'react'
import { Info } from 'lucide-react'
import type { InstanceApi } from '@ks/api-client'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@ks/ui'
import { useTranslation } from '@ks/i18n/react'

export interface StoryPromptInfoProps {
  instanz: InstanceApi
  libraryId: string
  queryId: string
  /** Sitzungs-Kopfzeilen der Abrufe (anonym: `X-Session-ID`). */
  headers?: Record<string, string>
}

/** Ein Teil des Gesendeten, wie die Route ihn liefert (`src/lib/chat/prompt-teile.ts`). */
export type PromptInfoTeil =
  | { art: 'text'; rolle: string; text: string }
  | { art: 'quellen'; textstellen?: number; dokumente?: number }
  | { art: 'verlauf'; nachrichten?: number }

type Stand =
  | { art: 'laedt' }
  | { art: 'ok'; teile: PromptInfoTeil[]; model: string; ausCache: boolean }
  | { art: 'nicht_einsehbar' }
  | { art: 'fehlt' }
  | { art: 'fehler' }

const zahl = (w: unknown): number | undefined => (typeof w === 'number' && Number.isFinite(w) ? w : undefined)

function teilAus(roh: unknown): PromptInfoTeil | null {
  const o = (typeof roh === 'object' && roh !== null ? roh : {}) as Record<string, unknown>
  if (o.art === 'text' && typeof o.text === 'string' && typeof o.rolle === 'string') return { art: 'text', rolle: o.rolle, text: o.text }
  if (o.art === 'quellen') return { art: 'quellen', textstellen: zahl(o.textstellen), dokumente: zahl(o.dokumente) }
  if (o.art === 'verlauf') return { art: 'verlauf', nachrichten: zahl(o.nachrichten) }
  return null
}

/** Antwort der Route in den Stand des Fensters; alles Unerwartete ist ein Fehler, kein leerer Text. */
export function promptStandAus(json: unknown): Stand {
  const o = (typeof json === 'object' && json !== null ? json : {}) as Record<string, unknown>
  if (o.status === 'ok' && Array.isArray(o.teile) && typeof o.model === 'string') {
    const teile = o.teile.map(teilAus)
    if (teile.length > 0 && teile.every((x): x is PromptInfoTeil => x !== null)) return { art: 'ok', teile, model: o.model, ausCache: o.ausCache === true }
  }
  if (o.status === 'nicht_einsehbar') return { art: 'nicht_einsehbar' }
  if (o.status === 'fehlt') return { art: 'fehlt' }
  return { art: 'fehler' }
}

export function StoryPromptInfo({ instanz, libraryId, queryId, headers }: StoryPromptInfoProps): React.ReactElement {
  const { t } = useTranslation()
  const [offen, setOffen] = React.useState(false)
  const [stand, setStand] = React.useState<Stand>({ art: 'laedt' })

  React.useEffect(() => {
    if (!offen) return
    let abgebrochen = false
    setStand({ art: 'laedt' })
    instanz.fetch(`/api/chat/${encodeURIComponent(libraryId)}/queries/${encodeURIComponent(queryId)}/prompt`, { cache: 'no-store', headers })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const naechster = promptStandAus(await res.json())
        if (!abgebrochen) setStand(naechster)
      })
      .catch((e: unknown) => {
        console.error('[StoryPromptInfo] Gesendeter Text nicht ladbar', e)
        if (!abgebrochen) setStand({ art: 'fehler' })
      })
    return () => { abgebrochen = true }
    // `headers` ist je Render ein neues Objekt; sein Inhalt haengt an der Sitzung, nicht am Oeffnen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offen, instanz, libraryId, queryId])

  const hinweis = stand.art === 'ok'
    ? t(stand.ausCache ? 'website.story.promptAusCache' : 'website.story.promptUntertitel', { model: stand.model })
    : t('website.story.promptTitel')
  return (
    <>
      <button
        type="button"
        onClick={() => setOffen(true)}
        title={t('website.story.promptInfo')}
        aria-label={t('website.story.promptInfo')}
        className="-my-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-neutral-500 transition-colors hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-story-prompt-info
      >
        <Info className="h-4 w-4" aria-hidden="true" />
      </button>
      {offen && (
        <Dialog open onOpenChange={setOffen}>
          <DialogContent className="flex max-h-[85dvh] w-[calc(100vw-1.5rem)] max-w-3xl flex-col gap-0 overflow-hidden p-0" data-story-prompt-fenster>
            <DialogHeader className="space-y-1 border-b p-4 pr-10 text-left">
              <DialogTitle>{t('website.story.promptTitel')}</DialogTitle>
              <DialogDescription>{hinweis}</DialogDescription>
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {stand.art === 'laedt' && <p role="status" className="text-sm text-neutral-500">{t('website.story.promptLaden')}</p>}
              {stand.art === 'fehler' && <p role="alert" className="text-sm text-destructive">{t('website.story.promptFehler')}</p>}
              {stand.art === 'nicht_einsehbar' && <p className="text-sm text-neutral-700" data-story-prompt-hinweis>{t('website.story.promptNichtEinsehbar')}</p>}
              {stand.art === 'fehlt' && <p className="text-sm text-neutral-700" data-story-prompt-hinweis>{t('website.story.promptFehlt')}</p>}
              {stand.art === 'ok' && (
                <div className="space-y-3" data-story-prompt-teile>
                  {stand.teile.map((teil, i) => {
                    if (teil.art === 'text') {
                      return (
                        <div key={i}>
                          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-500">{t(teil.rolle === 'system' ? 'website.story.promptRolleSystem' : 'website.story.promptRolleFrage')}</p>
                          <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-neutral-800" data-story-prompt-text>{teil.text}</pre>
                        </div>
                      )
                    }
                    const text = teil.art === 'quellen'
                      ? (teil.textstellen !== undefined && teil.dokumente !== undefined
                          ? t('website.story.promptQuellen', { textstellen: teil.textstellen, dokumente: teil.dokumente })
                          : t('website.story.promptQuellenOhneZahl'))
                      : (teil.nachrichten !== undefined ? t('website.story.promptVerlauf', { count: teil.nachrichten }) : t('website.story.promptVerlaufOhneZahl'))
                    return <p key={i} className="border-l-2 border-black/15 pl-3 text-sm italic text-neutral-600" data-story-prompt-platzhalter={teil.art}>{text}</p>
                  })}
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
