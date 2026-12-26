'use client'

/**
 * „5 dabei“ im Kopf von Archiv und Galerie (Owner 26.12.2026): Initialen und
 * Anzahl, aufgeklappt Namen, Rollen und „eingeladen von …“. Fragt nur, wenn die
 * Person selbst dabei ist; ob das stimmt, entscheidet der Server.
 */

import { useState } from 'react'
import { Loader2, Users } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { Button, Popover, PopoverContent, PopoverTrigger } from '@ks/ui'
import { useTranslation } from '@ks/i18n/react'
import { useLibraryRole } from '@ks/module-explorer/react'
import { useAuthCapabilities } from '@/lib/auth/client'
import { AnfrageFehler, rufe } from '@/components/einladung/anfrage'
import { EinladenDialog } from '@/components/einladung/einladen-dialog'
import type { Dabei } from '@/types/library-dabei'
import { ZugriffLink } from '@/components/library/zugriff/zugriff-link'
import { DabeiListe } from './dabei-liste'
import { initialen } from './initialen'

const SICHTBARE_INITIALEN = 3

export function WerIstDabei({ libraryId }: { libraryId?: string }) {
  const { multipleUsers } = useAuthCapabilities()
  const { role, isLoading } = useLibraryRole(libraryId)
  // Fremde und Anonyme fragen gar nicht erst; im Ein-Personen-Betrieb gibt es keine Mitglieder.
  if (!libraryId || !multipleUsers || isLoading || role === 'anonymous' || role === 'guest') return null
  return <Kopf key={libraryId} libraryId={libraryId} />
}

function Kopf({ libraryId }: { libraryId: string }) {
  const { t } = useTranslation()
  const [offen, setOffen] = useState(false)
  const [einladen, setEinladen] = useState(false)
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['library-dabei', libraryId],
    queryFn: () => rufe<Dabei>(`/api/libraries/${encodeURIComponent(libraryId)}/members/dabei`),
    retry: false,
    staleTime: 60_000,
  })

  // Nicht (mehr) dabei: gar nichts zeigen, auch keine Anzahl.
  if (error instanceof AnfrageFehler && [401, 403, 404].includes(error.status)) return null
  if (!data && !error) return null
  const beschriftung = data ? t('dabei.anzahl', { anzahl: data.personen.length }) : t('dabei.titel')
  return (
    <>
      <Popover open={offen} onOpenChange={(o) => { setOffen(o); if (o) void refetch() }}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="sm" className="h-9 shrink-0 gap-1.5 px-2" title={t('dabei.titel')} aria-label={`${t('dabei.titel')} ${beschriftung}`}>
            <span className="hidden -space-x-1.5 sm:flex" aria-hidden>
              {data?.personen.slice(0, SICHTBARE_INITIALEN).map((p, i) => (
                <span key={i} className="flex h-6 w-6 items-center justify-center rounded-full border border-background bg-muted text-[10px] font-medium">{initialen(p.name)}</span>
              ))}
            </span>
            <Users className="h-4 w-4 sm:hidden" aria-hidden />
            <span className="text-xs tabular-nums">
              {data ? <><span className="sm:hidden">{data.personen.length}</span><span className="hidden sm:inline">{beschriftung}</span></> : <span className="hidden sm:inline">{beschriftung}</span>}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="max-h-[70dvh] w-[min(24rem,calc(100vw-1rem))] overflow-y-auto p-0">
          <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b bg-popover px-4 py-2">
            <h2 className="flex items-center gap-2 text-sm font-medium">
              {t('dabei.titel')}{isFetching ? <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" /> : null}
            </h2>
            {data?.darfEinladen ? <Button size="sm" onClick={() => { setOffen(false); setEinladen(true) }}>{t('dabei.einladen')}</Button> : null}
          </div>
          {error ? (
            <div className="space-y-2 px-4 py-3 text-sm">
              <p className="text-destructive">{t('dabei.ladefehler')}</p>
              <Button size="sm" variant="outline" onClick={() => void refetch()}>{t('einladung.nochmal')}</Button>
            </div>
          ) : null}
          {data ? <DabeiListe libraryId={libraryId} dabei={data} onGeaendert={() => void refetch()} /> : null}
          {data ? <div className="border-t px-4 py-3"><ZugriffLink libraryId={libraryId} onClick={() => setOffen(false)} /></div> : null}
        </PopoverContent>
      </Popover>
      {data?.darfEinladen ? <EinladenDialog libraryId={libraryId} open={einladen} onOpenChange={setEinladen} onGesendet={() => void refetch()} /> : null}
    </>
  )
}
