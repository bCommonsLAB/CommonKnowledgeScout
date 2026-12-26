'use client'

/**
 * „Wer hat Zugriff?“ einer Library. Welche Fassung erscheint, sagt der Server
 * (`sicht`). Ist der Stand fehlend oder aelter als ein Tag, prueft die Seite beim
 * Oeffnen einmal selbst; einen Lauf im Hintergrund gibt es nicht.
 */

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, AlertDescription, Button } from '@ks/ui'
import { useSetActiveLibraryId } from '@ks/shell/react'
import { AnfrageFehler, rufe } from '@/components/einladung/anfrage'
import type { ZugriffeAnsicht } from '@/types/library-zugriffe'
import { SichtEinfach } from './sicht-einfach'
import { SichtVoll } from './sicht-voll'
import { useWorte } from './worte'

export function ZugriffSeite({ libraryId }: { libraryId: string }) {
  const w = useWorte()
  const { t } = w
  const cache = useQueryClient()
  const setActiveLibraryId = useSetActiveLibraryId()
  const pfad = `/api/libraries/${encodeURIComponent(libraryId)}/zugriffe`
  const schluessel = ['library-zugriffe', libraryId]
  const { data: a, error, refetch, isFetching } = useQuery({ queryKey: schluessel, queryFn: () => rufe<ZugriffeAnsicht>(pfad), retry: false, refetchOnWindowFocus: false })
  const pruefung = useMutation({ mutationFn: () => rufe<ZugriffeAnsicht>(pfad, 'POST'), onSuccess: (neu) => cache.setQueryData(schluessel, neu) })

  const selbst = useRef(false)
  const { mutate } = pruefung
  const faellig = a?.sicht === 'voll' && a.pruefungFaellig
  useEffect(() => {
    if (!faellig || selbst.current) return
    selbst.current = true
    mutate()
  }, [faellig, mutate])

  if (!a) {
    if (!error) return <p className="flex items-center gap-2 text-[15px] text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />{t('zugriff.laedt')}</p>
    const fremd = error instanceof AnfrageFehler && [401, 403, 404].includes(error.status)
    return (
      <Alert>
        <AlertDescription className="space-y-3 text-[15px]">
          <p>{t(fremd ? 'zugriff.nichtGefunden' : 'zugriff.ladefehler')}</p>
          {fremd ? null : <Button variant="outline" disabled={isFetching} onClick={() => void refetch()}>{t('einladung.nochmal')}</Button>}
        </AlertDescription>
      </Alert>
    )
  }

  /** Wer nur liest, kommt aus der Galerie; sie zeigt die gerade gewaehlte Library. */
  const waehle = () => {
    setActiveLibraryId(libraryId)
    localStorage.setItem('activeLibraryId', libraryId)
  }
  return (
    <>
      <header className="space-y-2">
        <Link href={a.sicht === 'voll' ? '/library' : '/library/gallery'} onClick={waehle} className="inline-flex items-center gap-1.5 text-[15px] underline-offset-4 hover:underline">
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />{t('zugriff.zurueck', { raum: a.raum })}
        </Link>
        <h1 className="text-2xl font-semibold">{t('zugriff.titel')}</h1>
        <p className="text-[15px] text-muted-foreground">{t('zugriff.einleitung', { raum: a.raum })}</p>
      </header>
      {pruefung.error ? <Alert variant="destructive"><AlertDescription className="text-[15px]">{t('zugriff.pruefFehler')}</AlertDescription></Alert> : null}
      {a.sicht === 'voll'
        ? <SichtVoll libraryId={libraryId} a={a} w={w} prueft={pruefung.isPending} onPruefen={() => mutate()} onEingeladen={() => void refetch()} onGeklaert={(neu) => cache.setQueryData(schluessel, neu)} />
        : <SichtEinfach a={a} w={w} />}
    </>
  )
}
