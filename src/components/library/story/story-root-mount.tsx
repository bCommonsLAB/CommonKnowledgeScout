'use client'

/**
 * Montagepunkt der Story-Mitte in der Voll-App (D6c): `StoryRoot` aus
 * `@ks/module-story` mit dem, was nur die App kennt — Anmeldung (Clerk),
 * Perspektive aus dem Story-Context (Perspektiven-Seite), Konfig-Texte und
 * Eingabegrenze der Library, Filter und Dokumentenzahl der Galerie, Belege
 * an die Galerie, KI-Hinweis, Konfig-Anzeige, Protokoll und Debug als
 * Fuesse. Ersetzt `ChatPanel variant="embedded"`.
 *
 * Die Auswahl in der Adresse (`q=`) bindet weiterhin `StoryAuswahlUrl`, die
 * aktive Sitzung teilen App und Paket ueber `useStorySitzungId`.
 */

import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { useUser } from '@/lib/auth/client'
import { useAtomValue, useSetAtom } from 'jotai'
import { SAME_ORIGIN_API } from '@ks/api-client'
import { useLibraries } from '@ks/shell/react'
import { pickLocalized, type DocReference } from '@ks/contracts'
import { useTranslation } from '@ks/i18n/react'
import { chatReferencesAtom, galleryFiltersAtom, useGalleryData } from '@ks/module-explorer/react'
import { StoryRoot, type Nachricht, type Perspektive } from '@ks/module-story/react'
import { useStoryContext } from '@/hooks/use-story-context'
import { useLibraryConfig } from '@/hooks/use-library-config'
import { getInitialGenderInclusive } from '@/components/library/chat/utils/chat-storage'
import { resolveSiteTheme } from '@ks/module-website'
import { AppLogo } from '@/components/shared/app-logo'
import { StoryAntwortFuss, StoryUebersichtFuss } from './story-fuss'
import { useFragenGesperrt } from '@/components/library/verbunden/use-fragen-gesperrt'

export function StoryRootMount({ libraryId, filterAnzeige }: { libraryId: string; filterAnzeige?: ReactNode }) {
  const { isSignedIn } = useUser()
  const story = useStoryContext()
  const libraries = useLibraries()
  const { locale } = useTranslation()
  const { cfg, loading, error } = useLibraryConfig(libraryId)
  const filter = useAtomValue(galleryFiltersAtom)
  const setBelege = useSetAtom(chatReferencesAtom)
  // Gendergerechte Sprache: wie bisher aus dem gespeicherten Story-Kontext (Perspektiven-Seite schreibt ihn).
  const [genderInclusive] = useState(() => getInitialGenderInclusive())
  // Dokumente der (gefilterten) Galerie aus dem geteilten Zustand — kein zweiter Abruf.
  const galerie = useGalleryData(filter || {}, 'story', '', libraryId, { skipApiCall: true })

  const perspektive = useMemo<Perspektive>(
    () => ({
      targetLanguage: story.targetLanguage,
      character: story.character,
      accessPerspective: story.accessPerspective,
      socialContext: story.socialContext,
      genderInclusive,
      llmModel: story.llmModel,
    }),
    [story.targetLanguage, story.character, story.accessPerspective, story.socialContext, story.llmModel, genderInclusive],
  )

  // Konfig (publicPublishing.story): Texte ueber den Karten; Titel und Zweizeiler
  // der Library stehen seit D10 im Kopf der Seite (StoryModeHeader).
  // Welle H3: Bei einer verbundenen Library ohne „Fragen stellen“ bleibt die Eingabe sichtbar, aber gesperrt.
  const fragenGesperrt = useFragenGesperrt(libraryId)

  const kopf = useMemo(() => {
    const library = libraries.find((lib) => lib.id === libraryId)
    // ADR 0014: Fassung der Oberflaechensprache
    const story = pickLocalized(library?.config?.publicPublishing?.story, locale)
    return {
      themenTitel: story?.topicsTitle || undefined,
      themenIntro: story?.topicsIntro || undefined,
    }
  }, [libraries, libraryId, locale])

  // N5: Akzent der Antwort-Bausteine (Plakette, umrandete Zitatmarken, „Deine Frage")
  // folgt dem Design-Profil der Library — wie die Website; ohne Profil der Vorlagen-Akzent.
  const storyFarben = useMemo(() => {
    const library = libraries.find((lib) => lib.id === libraryId)
    const r = resolveSiteTheme(library?.config?.publicPublishing?.siteTheme)
    // Marken in der lesbaren Fassung des Akzents (bei hellem Akzent abgedunkelt, 09.11.2026).
    return { accent: r.accentStrong, ink: r.accentInk }
  }, [libraries, libraryId])

  // D12e: folgt der gezeigten Antwort; ohne Antwort leer (rechts der Katalog).
  const onBelege = useCallback((references: DocReference[], queryId: string | null) => setBelege({ references, queryId: queryId ?? undefined }), [setBelege])
  const antwortFuss = useCallback(
    (antwort: Nachricht) => <StoryAntwortFuss libraryId={libraryId} antwort={antwort} llmModel={story.llmModel} />,
    [libraryId, story.llmModel],
  )
  const uebersichtFuss = useCallback(
    ({ queryId }: { queryId: string | null }) => <StoryUebersichtFuss libraryId={libraryId} queryId={queryId} llmModel={story.llmModel} />,
    [libraryId, story.llmModel],
  )

  if (loading) return <div className="p-6 text-sm text-muted-foreground">Lade Story…</div>
  if (error) return <div className="p-6 text-sm text-destructive">{error}</div>
  if (!cfg) return <div className="p-6 text-sm text-muted-foreground">Keine Konfiguration gefunden.</div>

  return (
    // display:contents — kein Layout-Kasten, aber die Akzent-Variablen vererben an die Antwort-Bausteine.
    <div className="contents" style={{ ['--story-accent' as string]: storyFarben.accent, ['--zitat-mark' as string]: storyFarben.ink }}>
      <StoryRoot
        libraryId={libraryId}
        instanz={SAME_ORIGIN_API}
        viewer={{ isSignedIn: isSignedIn === true }}
        perspektive={perspektive}
        kopf={kopf}
        // D12x: solange die Galerie laedt, keine Zahl (sonst stand kurz „0 Dokumente").
        dokumente={galerie.loading ? null : galerie.totalCount || 0}
        filter={filter}
        filterAnzeige={filterAnzeige}
        eingabe={{
          placeholder: cfg.config.placeholder, maxZeichen: cfg.config.maxChars, maxZeichenHinweis: cfg.config.maxCharsWarningMessage,
          gesperrt: fragenGesperrt,
        }}
        onBelege={onBelege}
        antwortFuss={antwortFuss}
        uebersichtFuss={uebersichtFuss}
        loeschenErlaubt
        antwortAvatar={<AppLogo size={32} />}
      />
    </div>
  )
}
