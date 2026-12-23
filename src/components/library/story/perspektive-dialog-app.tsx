'use client'

/**
 * Der Perspektiv-Dialog aus `@ks/module-story` in der App (09.10.2026).
 *
 * Die App stellt Sprache und Modell zur Wahl und legt die Perspektive dort
 * ab, wo sie schon immer lag: in den Story-Atomen und im localStorage
 * (`saveStoryContextToLocalStorage` setzt auch das Flag „Perspektive
 * gewaehlt"), angemeldet zusaetzlich im Profil (`onProfil`). Montiert nur,
 * solange der Dialog offen ist — `useStoryContext` prueft beim Mount das
 * Modell gegen die Instanz.
 */

import { useEffect, useMemo } from 'react'
import { useUser } from '@/lib/auth/client'
import { useLlmModels } from '@ks/api-client'
import { useTranslation } from '@ks/i18n/react'
import { PerspektiveDialog, sprachenSortiert, type AntwortArtWahl, type AntwortLaengeWahl, type PerspektivWahl } from '@ks/module-story/react'
import { saveStoryContextToLocalStorage, useStoryContext } from '@/hooks/use-story-context'

export interface PerspektiveDialogAppProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Legt die Wahl im Profil ab (angemeldet; `useProfilPerspektive`). */
  onProfil: (wahl: PerspektivWahl) => void
  /** Zentrierter Dialog (Default) oder Blatt von rechts (Website-Story-Sektion, Welle N3). */
  darstellung?: 'dialog' | 'blatt'
  /** Antwortlaenge im Dialog zur Wahl stellen (Fragen-Sektion der Startseite). */
  antwortLaenge?: AntwortLaengeWahl
  /** Art der Antwort im Dialog zur Wahl stellen (Fragen-Sektion der Startseite, 01.12.2026). */
  antwortArt?: AntwortArtWahl
}

export function PerspektiveDialogApp({ open, onOpenChange, onProfil, darstellung, antwortLaenge, antwortArt }: PerspektiveDialogAppProps) {
  const { locale } = useTranslation()
  const { isSignedIn } = useUser()
  const ctx = useStoryContext()
  const modelle = useLlmModels('public')

  useEffect(() => {
    // Ohne Liste zeigt der Abschnitt „Keine Modelle verfuegbar"; der Grund gehoert in die Konsole.
    if (modelle.error) console.error('[PerspektiveDialogApp] Sprachmodelle nicht ladbar', modelle.error)
  }, [modelle.error])

  const wert = useMemo<PerspektivWahl>(
    () => ({
      targetLanguage: ctx.targetLanguage,
      character: ctx.character,
      accessPerspective: ctx.accessPerspective,
      socialContext: ctx.socialContext,
      llmModel: ctx.llmModel ?? '',
    }),
    [ctx.targetLanguage, ctx.character, ctx.accessPerspective, ctx.socialContext, ctx.llmModel],
  )
  const sprachen = useMemo(() => sprachenSortiert(locale, ctx.targetLanguageLabels), [locale, ctx.targetLanguageLabels])

  function speichern(wahl: PerspektivWahl) {
    ctx.setTargetLanguage(wahl.targetLanguage)
    ctx.setCharacter(wahl.character)
    ctx.setAccessPerspective(wahl.accessPerspective)
    ctx.setSocialContext(wahl.socialContext)
    // Die Vorgabe der Library ist keine eigene Wahl — sonst gaelte sie auch in anderen Libraries.
    const llmModel = ctx.alsEigeneWahl(wahl.llmModel)
    ctx.setLlmModel(llmModel)
    saveStoryContextToLocalStorage(wahl.targetLanguage, wahl.character, wahl.socialContext, wahl.accessPerspective, llmModel, !isSignedIn)
    onProfil({ ...wahl, llmModel })
  }

  return (
    <PerspektiveDialog
      open={open}
      onOpenChange={onOpenChange}
      wert={wert}
      onSpeichern={speichern}
      sprachwahl={{ sprachen, labels: ctx.targetLanguageLabels }}
      modellwahl={{ modelle: modelle.data ?? [], laedt: modelle.isLoading }}
      darstellung={darstellung}
      antwortLaenge={antwortLaenge}
      antwortArt={antwortArt}
    />
  )
}
