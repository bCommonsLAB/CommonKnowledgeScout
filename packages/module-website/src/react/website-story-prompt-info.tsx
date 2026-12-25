'use client'

/**
 * Prompt-Info an der Antwort (Owner 01.12.2026, Transparenz): ein i-Symbol hinter der Erklaerung
 * unter den Reitern. Ein Tipp oeffnet ein Fenster, das zeigt, wie die Frage an das Sprachmodell
 * formuliert ist — fuer Menschen, die nicht wissen, wie die Anwendung arbeitet. Nur eine
 * Ueberschrift und darunter EIN Text zum Scrollen: Anweisung, Frage, an der Stelle der Quellen ein
 * kursiver Hinweis, die Vorgabe zur Laenge, am Ende kursiv der Hinweis auf technische Vorgaben.
 * Keine Zwischenueberschriften, kein Modellname, keine Erklaerung im Kopf (Owner 01.12.2026).
 *
 * Seit 25.12.2026 auch VOR der Frage, an den Karten der Weiche: derselbe Aufbau, gebaut aus der
 * Fragebox und den Einstellungen (`POST /api/chat/<id>/prompt-vorschau`).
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

/** Woraus der Text gebaut wird: aus einer gegebenen Antwort oder vorab aus Frage und Einstellungen. */
export type PromptInfoQuelle =
  | { art: 'antwort'; queryId: string }
  | { art: 'vorschau'; adresse: string; frage: string; antwortLaenge: string }

export interface StoryPromptInfoProps {
  instanz: InstanceApi
  libraryId: string
  quelle: PromptInfoQuelle
  /** Name der Art, wenn mehrere i-Symbole nebeneinander stehen (Vorleser, Tooltip). */
  bezeichnung?: string
  /** Sitzungs-Kopfzeilen der Abrufe (anonym: `X-Session-ID`). */
  headers?: Record<string, string>
}

/** Ein Teil der Anfrage, wie die Route ihn liefert (`src/lib/chat/prompt-rekonstruktion.ts`). */
export type PromptInfoTeil = { art: 'text'; text: string } | { art: 'quellen' | 'technik' }

type Stand =
  | { art: 'laedt' }
  | { art: 'ok'; teile: PromptInfoTeil[] }
  | { art: 'fehlt' }
  /** `detail`: technische Meldung (z. B. „HTTP 404"), klein unter dem Klartext — fuer die Fehlersuche. */
  | { art: 'fehler'; detail?: string }

/** Vor der Frage sind die Quellen noch nicht gefunden — der Hinweis sagt das. */
const TEXTE: Record<PromptInfoQuelle['art'], { quellen: string; technik: string; untertitel: string }> = {
  antwort: { quellen: 'website.story.promptQuellen', technik: 'website.story.promptTechnik', untertitel: 'website.story.promptUntertitel' },
  vorschau: { quellen: 'website.story.promptQuellenVorher', technik: 'website.story.promptTechnik', untertitel: 'website.story.promptUntertitelVorher' },
}

function abrufen({ instanz, libraryId, quelle, headers }: StoryPromptInfoProps): Promise<Response> {
  if (quelle.art === 'antwort') return instanz.fetch(`/api/chat/${encodeURIComponent(libraryId)}/queries/${encodeURIComponent(quelle.queryId)}/prompt`, { cache: 'no-store', headers })
  return instanz.fetch(quelle.adresse, { method: 'POST', cache: 'no-store', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: quelle.frage, answerLength: quelle.antwortLaenge }) })
}

function teilAus(roh: unknown): PromptInfoTeil | null {
  const o = (typeof roh === 'object' && roh !== null ? roh : {}) as Record<string, unknown>
  if (o.art === 'text' && typeof o.text === 'string') return { art: 'text', text: o.text }
  if (o.art === 'quellen' || o.art === 'technik') return { art: o.art }
  return null
}

/** Antwort der Route in den Stand des Fensters; alles Unerwartete ist ein Fehler, kein leerer Text. */
export function promptStandAus(json: unknown): Stand {
  const o = (typeof json === 'object' && json !== null ? json : {}) as Record<string, unknown>
  if (o.status === 'ok' && Array.isArray(o.teile)) {
    const teile = o.teile.map(teilAus)
    if (teile.length > 0 && teile.every((x): x is PromptInfoTeil => x !== null)) return { art: 'ok', teile }
  }
  if (o.status === 'fehlt') return { art: 'fehlt' }
  return { art: 'fehler' }
}

export function StoryPromptInfo(p: StoryPromptInfoProps): React.ReactElement {
  const { t } = useTranslation()
  const texte = TEXTE[p.quelle.art]
  const hinweis = p.bezeichnung ? t('website.story.promptInfoZu', { label: p.bezeichnung }) : t('website.story.promptInfo')
  const [offen, setOffen] = React.useState(false)
  const [stand, setStand] = React.useState<Stand>({ art: 'laedt' })

  React.useEffect(() => {
    if (!offen) return
    let abgebrochen = false
    setStand({ art: 'laedt' })
    abrufen(p)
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
    // Geladen wird beim Oeffnen, mit dem Stand von da: Hinter dem offenen Fenster aendert sich nichts,
    // `p` selbst ist aber je Render ein neues Objekt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offen])

  return (
    <>
      <button
        type="button"
        onClick={() => setOffen(true)}
        title={hinweis}
        aria-label={hinweis}
        className="relative -my-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-neutral-500 transition-colors hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring after:absolute after:-inset-1"
        data-story-prompt-info
      >
        <Info className="h-4 w-4" aria-hidden="true" />
      </button>
      {offen && (
        <Dialog open onOpenChange={setOffen}>
          <DialogContent className="flex max-h-[85dvh] w-[calc(100vw-1.5rem)] max-w-3xl flex-col gap-0 overflow-hidden p-0" data-story-prompt-fenster>
            <DialogHeader className="space-y-1 border-b p-4 pr-10 text-left">
              <DialogTitle>{t('website.story.promptTitel')}</DialogTitle>
              {/* Nur fuer Vorleser: Der Kopf zeigt allein die Ueberschrift. */}
              <DialogDescription className="sr-only">{t(texte.untertitel)}</DialogDescription>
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
                    if (teil.art === 'text') return <p key={i} className="whitespace-pre-wrap break-words text-sm leading-relaxed text-neutral-800" data-story-prompt-text>{teil.text}</p>
                    return <p key={i} className="border-l-2 border-black/15 pl-3 text-sm italic text-neutral-600" data-story-prompt-platzhalter={teil.art}>{t(texte[teil.art])}</p>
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
