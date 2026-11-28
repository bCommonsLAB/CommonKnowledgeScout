/**
 * @fileoverview Hook fuer den Reiter „Uebersetzungen" der Datei-Vorschau.
 *
 * @description
 * Laedt den Zustand der Uebersetzungen ueber `/api/library/[libraryId]/doc-translations`
 * und fuehrt die Aktionen aus (korrigieren, verwerfen, behalten, neu uebersetzen).
 * Solange eine Sprache uebersetzt wird, fragt er alle paar Sekunden nach.
 *
 * @module hooks/library/job-report-tab
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { DocTranslationsState, RowTarget } from '@/lib/doc-translations/types'

const POLL_MS = 5000

export type TranslationAction = 'save' | 'discard' | 'keep' | 'retranslate'

export interface DocTranslationsHandle {
  state: DocTranslationsState | null
  loading: boolean
  error: string | null
  /** Laufende Aktion als `<locale>:<action>:<ziel>`, sonst null. */
  busy: string | null
  /** Was Aufmerksamkeit braucht: ueberholt, fehlgeschlagen, verwaist. */
  attention: number
  reload: () => Promise<void>
  act: (locale: string, action: TranslationAction, target?: RowTarget, value?: string) => Promise<boolean>
}

async function readError(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as { error?: unknown } | null
  return typeof body?.error === 'string' ? body.error : `HTTP ${res.status}`
}

export function countAttention(state: DocTranslationsState | null): number {
  if (!state) return 0
  return state.locales.reduce((sum, l) => sum + l.counts.outdated + l.orphans.length + (l.jobStatus === 'failed' ? 1 : 0), 0)
}

export function useDocTranslations(libraryId: string, fileId: string, enabled: boolean): DocTranslationsHandle {
  const [state, setState] = useState<DocTranslationsState | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const requestRef = useRef(0)
  const url = `/api/library/${encodeURIComponent(libraryId)}/doc-translations`

  const reload = useCallback(async () => {
    if (!enabled || !libraryId || !fileId) return
    const request = ++requestRef.current
    try {
      const res = await fetch(`${url}?fileId=${encodeURIComponent(fileId)}`, { cache: 'no-store' })
      if (!res.ok) throw new Error(await readError(res))
      const next = (await res.json()) as DocTranslationsState
      if (request === requestRef.current) {
        setState(next)
        setError(null)
      }
    } catch (e) {
      if (request === requestRef.current) setError(e instanceof Error ? e.message : String(e))
    }
  }, [enabled, libraryId, fileId, url])

  useEffect(() => {
    setState(null)
    setError(null)
    if (!enabled || !libraryId || !fileId) return
    setLoading(true)
    void reload().finally(() => setLoading(false))
  }, [enabled, libraryId, fileId, reload])

  const pending = state?.locales.some((l) => l.jobStatus === 'pending') ?? false
  useEffect(() => {
    if (!pending) return
    const timer = setInterval(() => void reload(), POLL_MS)
    return () => clearInterval(timer)
  }, [pending, reload])

  const act = useCallback<DocTranslationsHandle['act']>(
    async (locale, action, target, value) => {
      setBusy(`${locale}:${action}:${target ? JSON.stringify(target) : ''}`)
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileId, locale, action, target, value }),
        })
        if (!res.ok) throw new Error(await readError(res))
        if (action === 'retranslate') await reload()
        else setState((await res.json()) as DocTranslationsState)
        return true
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e))
        return false
      } finally {
        setBusy(null)
      }
    },
    [url, fileId, reload],
  )

  return { state, loading, error, busy, attention: countAttention(state), reload, act }
}
