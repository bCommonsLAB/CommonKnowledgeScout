'use client'

/**
 * Zustand der Story-Sektion (Welle N1): die Konversation aus
 * `@ks/module-story` OHNE Themenuebersicht, dazu die Zahl des Katalogs und
 * die zitierten Dokumente fuer die Belegliste. Anmeldung, Perspektive und
 * Eingabegrenzen reicht seit WE3 der Gastgeber herein
 * (`WebsiteStoryGastgeber`); jeder Abruf geht ueber seine Instanz.
 *
 * Dieselbe Sitzung wie der Story-Modus (`useStorySitzungId` im Hook): Was
 * hier gefragt wird, steht dort in der Chronik.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSessionHeaders, type InstanceApi } from '@ks/api-client'
import type { DocCardMeta, DocReference, GalleryFilters } from '@ks/contracts'
import { paare, useNeuStellen, useStoryKonversation } from '@ks/module-story/react'
import { sichtbaresPaar, storyFilterParams } from '..'
import { paarKennung, useAntwortSchliessen } from './use-antwort-schliessen'
import type { WebsiteStoryGastgeber } from './website-story-gastgeber'

/** Belege einer Antwort fuer das Blatt rechts. */
export interface BelegeBlatt {
  references: DocReference[]
  queryId: string | null
}

type SessionHeaders = ReturnType<typeof useSessionHeaders>

function alsHeaders(h: SessionHeaders): Record<string, string> | undefined {
  return Object.keys(h).length > 0 ? (h as Record<string, string>) : undefined
}

/**
 * `filter`: Facettenfilter der Sektion (`filter="year=2026"`) — gilt fuer Chat, Belege und die Zahl des Katalogs.
 * `regelsatz`: benannter Regelsatz (`rules=einladung`, Owner 09.11.2026) — geht als `rules` an den Stream. Seit
 * 01.12.2026 die vom Besucher gewaehlte Art der Antwort, vorbelegt mit der Vorgabe der Sektion (`use-antwort-art.ts`).
 */
export function useWebsiteStory(gastgeber: WebsiteStoryGastgeber, libraryId: string, filter?: GalleryFilters, regelsatz?: string) {
  const { instanz, angemeldet, perspektive, eingabe } = gastgeber
  const sessionHeaders = useSessionHeaders(angemeldet)

  const k = useStoryKonversation({
    libraryId,
    instanz,
    isSignedIn: angemeldet,
    perspektive,
    // Keine Themenuebersicht auf der Startseite — nur Frage und Antwort.
    dokumente: null,
    ohneUebersicht: true,
    filter,
    regelsatz,
    maxZeichen: eingabe.maxZeichen,
    maxZeichenHinweis: eingabe.maxZeichenHinweis,
  })
  // Alle Paare der Sitzung fuer Zaehler und Verweis; sichtbar ist nur das
  // juengste (wie eine Suche, Owner 08.11.2026).
  const alle = useMemo(() => paare(k.nachrichten), [k.nachrichten])
  // Hat der Leser die juengste Antwort geschlossen, ist kein Paar sichtbar; alle zaehlen dann als fruehere.
  const { geschlossen, schliessen } = useAntwortSchliessen(libraryId)
  const sichtbar = useMemo(() => {
    const juengstes = sichtbaresPaar(alle)
    const zu = juengstes.paar !== null && !k.laeuft && paarKennung(juengstes.paar) === geschlossen
    return zu ? { paar: null, fruehere: alle.length } : juengstes
  }, [alle, geschlossen, k.laeuft])
  // Nach „Mit dieser Perspektive starten": die sichtbare Frage neu stellen, ohne weiteren Klick.
  // Auch eine geaenderte Antwortlaenge stellt die Frage neu (sie steht seit 24.11.2026 im selben Dialog),
  // ebenso eine geaenderte Art der Antwort (01.12.2026: Dialog oder Direkt-Knopf am Ende der Antwort).
  useNeuStellen({ stand: `${k.stand}|${k.antwortLaenge}|${regelsatz ?? ''}`, laeuft: k.laeuft, frage: sichtbar.paar?.frage.text ?? null, frageSenden: k.frageSenden, neuStarten: k.neuStarten })

  // Zahl des Katalogs fuer den Weg „alle Quellen" in der Belegliste (anonym lesbar).
  const [katalogAnzahl, setKatalogAnzahl] = useState<number>(0)
  useEffect(() => {
    let abgebrochen = false
    const params = storyFilterParams(filter, new URLSearchParams({ limit: '1' }))
    instanz.fetch(`/api/chat/${encodeURIComponent(libraryId)}/docs?${params.toString()}`, { cache: 'no-store', headers: alsHeaders(sessionHeaders) })
      .then(async (res) => {
        const json = (await res.json()) as { total?: unknown; error?: unknown }
        if (!res.ok) throw new Error(typeof json.error === 'string' ? json.error : `HTTP ${res.status}`)
        if (!abgebrochen && typeof json.total === 'number') setKatalogAnzahl(json.total)
      })
      .catch((e: unknown) => console.error('[useWebsiteStory] Katalog-Zahl nicht ladbar', e))
    return () => { abgebrochen = true }
    // `filterSchluessel` steht fuer den Inhalt des Filters (Objekt je Render neu).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instanz, libraryId, sessionHeaders, JSON.stringify(filter ?? {})])

  return { k, paare: alle, sichtbar, antwortSchliessen: schliessen, perspektive, loading: eingabe.laedt, error: eingabe.fehler, katalogAnzahl, sessionHeaders }
}

/** Was die Sektion aus dem Hook bekommt — fuer den ausgelagerten Konversationsblock. */
export type WebsiteStoryStand = ReturnType<typeof useWebsiteStory>

/**
 * Die zitierten Dokumente einer Antwort als `DocCardMeta` (Titel, Slug,
 * Plakette, Kennzeile) — derselbe Endpunkt, mit dem die Galerie fehlende
 * Referenz-Dokumente nachlaedt. Leer, solange nichts zitiert ist.
 */
export function useBelegDokumente(instanz: InstanceApi, libraryId: string, references: DocReference[], sessionHeaders: SessionHeaders): DocCardMeta[] {
  return useBelegDokumenteStand(instanz, libraryId, references, sessionHeaders).docs
}

/**
 * Wie `useBelegDokumente`, dazu `laedt`: true, solange die Dokumente zu DIESEN
 * Referenzen noch unterwegs sind. Die Karten-Darstellungen zeigen so lange
 * Platzhalter, statt erst die Textantwort und Sekunden spaeter die Karten
 * (Owner 10.11.2026).
 *
 * `fehler` (23.11.2026): Das Laden ist gescheitert (Netz, Server, HTTP-Fehler). Die
 * Karten-Darstellung zeigt dann einen Hinweis mit `erneut`, statt still zu verschwinden.
 */
export interface BelegDokumenteStand {
  docs: DocCardMeta[]
  laedt: boolean
  fehler: boolean
  erneut: () => void
}

export function useBelegDokumenteStand(instanz: InstanceApi, libraryId: string, references: DocReference[], sessionHeaders: SessionHeaders): BelegDokumenteStand {
  const [stand, setStand] = useState<{ docs: DocCardMeta[]; fuer: string; fehler: boolean }>({ docs: [], fuer: '', fehler: false })
  const [versuch, setVersuch] = useState(0)
  const setDocs = (docs: DocCardMeta[], fuer: string, fehler = false) => setStand({ docs, fuer, fehler })
  const fileIds = useMemo(() => Array.from(new Set(references.map((r) => r.fileId))).sort(), [references])
  const schluessel = fileIds.join('|')
  const erneut = useCallback(() => {
    setStand((s) => ({ ...s, fuer: '', fehler: false }))
    setVersuch((v) => v + 1)
  }, [])

  useEffect(() => {
    if (fileIds.length === 0) { setDocs([], ''); return }
    let abgebrochen = false
    const params = new URLSearchParams()
    for (const id of fileIds) params.append('fileId', id)
    instanz.fetch(`/api/chat/${encodeURIComponent(libraryId)}/docs/by-fileids?${params.toString()}`, { cache: 'no-store', headers: alsHeaders(sessionHeaders) })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const json = (await res.json()) as { items?: unknown }
        if (!Array.isArray(json.items)) throw new Error('Antwort ohne items')
        if (!abgebrochen) setDocs(json.items as DocCardMeta[], schluessel)
      })
      .catch((e: unknown) => {
        console.error('[useBelegDokumente] Zitierte Dokumente nicht ladbar', e)
        if (!abgebrochen) setDocs([], schluessel, true)
      })
    return () => { abgebrochen = true }
    // `schluessel` steht fuer die Menge der fileIds; `fileIds` selbst ist je Render neu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instanz, libraryId, schluessel, sessionHeaders, versuch])

  // Dokumente eines frueheren Referenz-Satzes gelten nicht fuer den neuen.
  const aktuell = stand.fuer === schluessel
  return { docs: aktuell ? stand.docs : [], laedt: fileIds.length > 0 && !aktuell, fehler: aktuell && stand.fehler, erneut }
}
