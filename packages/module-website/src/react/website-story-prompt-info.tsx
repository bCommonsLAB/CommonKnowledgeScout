'use client'

/**
 * Prompt-Info an der Antwort (Owner 02.12.2026, Transparenz): ein i-Symbol hinter der Erklaerung
 * unter den Reitern. Ein Tipp oeffnet ein Fenster, das zeigt, wie die Anfrage an das Sprachmodell
 * fuer DIESE Antwort aufgebaut ist: Anweisung, Frage, Vorgaben und Antwortregeln im Wortlaut. Was
 * am einzelnen Lauf haengt — frueheres Gespraech, Quellen, Kurzbeschreibungen der Dokumente — ist
 * an seiner Stelle nur kursiv BENANNT. Es ist eine Rekonstruktion aus den Einstellungen der
 * Antwort, kein Beleg des damals Gesendeten; das Fenster sagt das.
 *
 * Geladen wird erst beim Oeffnen, ueber die Instanz des Gastgebers
 * (`GET /api/chat/<id>/queries/<queryId>/prompt`). Fehlt die Auskunft oder scheitert das Laden,
 * steht das als Klartext da — nie ein leeres Fenster.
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

/** Ein Teil der Anfrage, wie die Route ihn liefert (`src/lib/chat/prompt-rekonstruktion.ts`). */
export type PromptInfoTeil =
  | { art: 'text'; rolle: string; text: string }
  | { art: 'verlauf' | 'quellen' | 'beschreibungen' }

type Stand =
  | { art: 'laedt' }
  | { art: 'ok'; teile: PromptInfoTeil[]; model: string | null }
  | { art: 'fehlt' }
  /** `detail`: technische Meldung (z. B. „HTTP 404"), klein unter dem Klartext — fuer die Fehlersuche. */
  | { art: 'fehler'; detail?: string }

const PLATZHALTER: Record<'verlauf' | 'quellen' | 'beschreibungen', string> = {
  verlauf: 'website.story.promptVerlauf',
  quellen: 'website.story.promptQuellen',
  beschreibungen: 'website.story.promptBeschreibungen',
}

function teilAus(roh: unknown): PromptInfoTeil | null {
  const o = (typeof roh === 'object' && roh !== null ? roh : {}) as Record<string, unknown>
  if (o.art === 'text' && typeof o.text === 'string' && typeof o.rolle === 'string') return { art: 'text', rolle: o.rolle, text: o.text }
  if (o.art === 'verlauf' || o.art === 'quellen' || o.art === 'beschreibungen') return { art: o.art }
  return null
}

/** Antwort der Route in den Stand des Fensters; alles Unerwartete ist ein Fehler, kein leerer Text. */
export function promptStandAus(json: unknown): Stand {
  const o = (typeof json === 'object' && json !== null ? json : {}) as Record<string, unknown>
  if (o.status === 'ok' && Array.isArray(o.teile)) {
    const teile = o.teile.map(teilAus)
    if (teile.length > 0 && teile.every((x): x is PromptInfoTeil => x !== null)) return { art: 'ok', teile, model: typeof o.model === 'string' && o.model ? o.model : null }
  }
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
        if (!abgebrochen) setStand({ art: 'fehler', detail: e instanceof Error ? e.message : String(e) })
      })
    return () => { abgebrochen = true }
    // `headers` ist je Render ein neues Objekt; sein Inhalt haengt an der Sitzung, nicht am Oeffnen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offen, instanz, libraryId, queryId])

  const hinweis = stand.art === 'ok' && stand.model ? t('website.story.promptUntertitelModell', { model: stand.model }) : t('website.story.promptUntertitel')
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
              {stand.art === 'fehler' && (
                <div>
                  <p role="alert" className="text-sm text-destructive">{t('website.story.promptFehler')}</p>
                  {stand.detail && <p className="mt-1 font-mono text-xs text-neutral-500" data-story-prompt-fehler-detail>{stand.detail}</p>}
                </div>
              )}
              {stand.art === 'fehlt' && <p className="text-sm text-neutral-700" data-story-prompt-hinweis>{t('website.story.promptFehlt')}</p>}
              {stand.art === 'ok' && (
                <div className="space-y-3" data-story-prompt-teile>
                  {stand.teile.map((teil, i) => {
                    if (teil.art === 'text') {
                      // Die Ueberschrift der Rolle nur einmal, vor ihrem ersten Stueck.
                      const erstes = !stand.teile.slice(0, i).some((v) => v.art === 'text' && v.rolle === teil.rolle)
                      return (
                        <div key={i}>
                          {erstes && <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-500">{t(teil.rolle === 'system' ? 'website.story.promptRolleSystem' : 'website.story.promptRolleFrage')}</p>}
                          <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-neutral-800" data-story-prompt-text>{teil.text}</pre>
                        </div>
                      )
                    }
                    return <p key={i} className="border-l-2 border-black/15 pl-3 text-sm italic text-neutral-600" data-story-prompt-platzhalter={teil.art}>{t(PLATZHALTER[teil.art])}</p>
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
