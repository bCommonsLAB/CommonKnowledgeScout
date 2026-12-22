'use client'

/**
 * Fragebox an einem Dokument in der App (Owner 22.12.2026): `DokumentFrage` aus dem
 * Story-Paket mit Anmeldung, Perspektive und Eingabegrenze der Library. Steht in der
 * Detailansicht der Galerie und in der ueber der Startseite.
 */

import { useUser } from '@/lib/auth/client'
import { DokumentFrage, type Nachricht } from '@ks/module-story/react'
import { useAngemeldeteInstanz } from '@/hooks/use-angemeldete-instanz'
import { useLibraryConfig } from '@/hooks/use-library-config'
import { useFragenGesperrt } from '@/components/library/verbunden/use-fragen-gesperrt'
import { useWebsitePerspektive } from '@/components/library/website/story/use-website-perspektive'
import { StoryAntwortFuss } from './story-fuss'

export function DokumentFrageApp({ libraryId, fileId }: { libraryId: string; fileId: string }) {
  const { isSignedIn } = useUser()
  const instanz = useAngemeldeteInstanz()
  const perspektive = useWebsitePerspektive()
  const gesperrt = useFragenGesperrt(libraryId)
  const { cfg, error } = useLibraryConfig(libraryId)

  if (gesperrt) return <p className="shrink-0 border-t px-4 py-3 text-xs text-muted-foreground">{gesperrt}</p>
  if (error) return <p role="alert" className="shrink-0 border-t px-4 py-3 text-xs text-destructive">{error}</p>
  // Konfig und Modell laden noch: ohne Modell antwortet der Server nicht.
  if (!cfg || !perspektive.llmModel) return null
  return (
    <DokumentFrage
      libraryId={libraryId}
      fileId={fileId}
      instanz={instanz}
      isSignedIn={isSignedIn === true}
      perspektive={perspektive}
      maxZeichen={cfg.config.maxChars}
      maxZeichenHinweis={cfg.config.maxCharsWarningMessage}
      fuss={(a: Nachricht) => <StoryAntwortFuss libraryId={libraryId} antwort={a} llmModel={perspektive.llmModel} nurDokument />}
    />
  )
}
