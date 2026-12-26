"use client"

/**
 * Liste „Reste geloeschter Dateien“: Name, Datum, „Endgueltig loeschen“ je Zeile
 * ueber denselben Dialog wie in der Dateiliste. Antwortet der Speicher nicht
 * eindeutig, steht hier der Grund und nichts zum Loeschen.
 */
import * as React from 'react'
import { Button } from '@ks/ui'
import { useTranslation } from '@ks/i18n/react'
import { useReste } from '@/hooks/use-reste'
import type { Rest } from '@/lib/quelle-loeschen/reste-typen'
import { LoeschDialog, type LoeschAuftrag } from './file-list/loesch-dialog'
import { ladeRestVorschau, loescheRest } from './file-list/quelle-loeschen-request'

export function ResteListe({ libraryId }: { libraryId: string }) {
  const { t, locale } = useTranslation()
  const { data, error, isFetching, refetch } = useReste(libraryId)
  const [auftrag, setAuftrag] = React.useState<LoeschAuftrag | null>(null)
  const [weg, setWeg] = React.useState<ReadonlySet<string>>(new Set())

  if (isFetching) return <p role="status" className="text-sm text-muted-foreground">{t('reste.laedt')}</p>
  const nochmal = <Button variant="outline" size="sm" onClick={() => { setWeg(new Set()); void refetch() }}>{t('reste.nochmal')}</Button>
  if (error || !data || !data.sicher) {
    return (
      <div className="space-y-3 text-sm">
        <p role="alert" className="text-destructive">{error || !data ? t('reste.ladefehler') : t('reste.unsicher')}</p>
        <p className="break-words text-muted-foreground">{error ? error.message : data && !data.sicher ? data.grund : null}</p>
        {nochmal}
      </div>
    )
  }

  const zeit = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' })
  const reste = data.reste.filter((r) => !weg.has(r.sourceId))
  const starte = (rest: Rest) => {
    const name = rest.name ?? t('reste.ohneName')
    setAuftrag({
      was: `„${name}“`,
      dateiSchonWeg: true,
      pruefe: () => ladeRestVorschau(libraryId, rest.sourceId),
      loesche: async (mitloeschen) => {
        const antworten = await loescheRest(libraryId, rest.sourceId, name, mitloeschen)
        // Bleibt etwas uebrig, bleibt auch die Zeile: Sonst waere der Rest nicht mehr erreichbar.
        if (antworten.every((a) => a.fehler === undefined && a.uebrig.length === 0)) setWeg((vorher) => new Set(vorher).add(rest.sourceId))
        return antworten
      },
    })
  }
  return (
    <div className="space-y-4 text-sm">
      <p className="text-muted-foreground">{t('reste.erklaerung')}</p>
      {reste.length === 0 ? <p>{t('reste.leer')}</p> : (
        <ul className="divide-y border-y">
          {reste.map((r) => (
            <li key={r.sourceId} className="flex items-center justify-between gap-4 py-2">
              <div className="min-w-0">
                <div className="break-words font-medium">{r.name ?? t('reste.ohneName')}</div>
                <div className="text-xs text-muted-foreground">
                  {r.zuletzt ? <>{t('reste.zuletzt')} <time dateTime={r.zuletzt}>{zeit.format(new Date(r.zuletzt))}</time></> : t('reste.ohneDatum')}
                </div>
              </div>
              <Button variant="destructive" size="sm" className="shrink-0" onClick={() => starte(r)}>{t('reste.loeschen')}</Button>
            </li>
          ))}
        </ul>
      )}
      {data.vielleichtVerschoben.length > 0 ? (
        <details>
          <summary className="cursor-pointer">{t('reste.verschoben')} ({data.vielleichtVerschoben.length})</summary>
          <p className="py-1 text-xs text-muted-foreground">{t('reste.verschobenErklaerung')}</p>
          <ul className="list-disc pl-5">
            {data.vielleichtVerschoben.map((v, i) => <li key={`${v.ort}-${i}`} className="break-words">{v.name} → {v.ort}</li>)}
          </ul>
        </details>
      ) : null}
      {data.uebergeben > 0 ? <p>{t('reste.uebergeben')} {data.uebergeben}</p> : null}
      {data.unklar > 0 ? <p>{t('reste.unklar')} {data.unklar}</p> : null}
      {nochmal}
      {auftrag ? <LoeschDialog auftrag={auftrag} onSchliessen={() => setAuftrag(null)} /> : null}
    </div>
  )
}
