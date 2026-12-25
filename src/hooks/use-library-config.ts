/**
 * Hook zum Laden der Library-Chat-Konfiguration
 * 
 * Lädt die Chat-Konfiguration für eine Bibliothek und behandelt Fehler.
 * Wird sowohl im Chat als auch in der Gallery verwendet.
 */

import { useEffect, useState } from 'react'
import { useLibraries } from '@ks/shell/react'
import { characterArrayToString } from '@/lib/chat/constants'
import { antwortArtenAus, pickLocalized, type AntwortArt } from '@ks/contracts'
import { useTranslation } from '@ks/i18n/react'

interface ChatConfigResponse {
  library: { id: string; label: string }
  /** Oeffentliche Angaben der Library; hier nur der Slug (Verweis auf die Verbrauchsseite). */
  publicPublishing?: { slugName?: string; carpetEnabled?: boolean }
  /** Art der Antwort (01.12.2026): benannte Regelsaetze MIT Bezeichnung, ohne Regeltext; leer = keine Auswahl. */
  antwortArten?: AntwortArt[]
  config: {
    placeholder?: string
    maxChars: number
    maxCharsWarningMessage?: string
    footerText?: string
    companyLink?: string
    targetLanguage?: string
    character?: string
    socialContext?: string
    genderInclusive?: boolean
    userPreferences?: {
      targetLanguage?: string
      character?: string
      socialContext?: string
      genderInclusive?: boolean
    }
  }
}

interface UseLibraryConfigResult {
  cfg: ChatConfigResponse | null
  loading: boolean
  error: string | null
}

/**
 * Hook zum Laden der Chat-Konfiguration einer Bibliothek
 * 
 * Prüft zuerst den Jotai State, dann API-Call als Fallback
 * 
 * @param libraryId - Die ID der Bibliothek
 * @returns Konfiguration, Loading-Status und Fehler
 */
export function useLibraryConfig(libraryId: string): UseLibraryConfigResult {
  const libraries = useLibraries()
  const { locale } = useTranslation()
  const [cfg, setCfg] = useState<ChatConfigResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load() {
      // Guard: Verhindere Fetches mit leerer/ungültiger libraryId (führt sonst zu /api/chat/config)
      if (!libraryId) {
        if (!cancelled) {
          setCfg(null)
          setError(null)
          setLoading(false)
        }
        return
      }

      setLoading(true)
      setError(null)
      
      // Prüfe zuerst im State
      const libraryFromState = libraries.find(lib => lib.id === libraryId)
      if (libraryFromState?.config?.chat) {
        // Der State traegt die Rohform mit allen Fassungen; wie die Config-Route hier die der
        // Oberflaechensprache waehlen (ADR 0014, Befund 26.12.2026: deutsche Seite, englische Karte).
        const { chat } = libraryFromState.config
        const texte = pickLocalized(
          { placeholder: chat.placeholder, maxCharsWarningMessage: chat.maxCharsWarningMessage, footerText: chat.footerText, localized: chat.localized },
          locale,
        )
        // Konvertiere zu ChatConfigResponse Format
        const configFromState: ChatConfigResponse = {
          library: { 
            id: libraryFromState.id, 
            label: libraryFromState.label
          },
          // Wie die Config-Route: ohne den Slug fehlt der Verweis auf die Verbrauchsseite (Befund 28.11.2026).
          publicPublishing: libraryFromState.config.publicPublishing
            ? {
                slugName: libraryFromState.config.publicPublishing.slugName,
                carpetEnabled: libraryFromState.config.publicPublishing.carpetEnabled === true,
              }
            : undefined,
          // Wie die Config-Route: nur Name, Bezeichnung und Erklaerung der Regelsaetze.
          antwortArten: antwortArtenAus(chat.antwortregelnVarianten, locale),
          config: {
            placeholder: texte.placeholder,
            maxChars: libraryFromState.config.chat?.maxChars || 2000,
            maxCharsWarningMessage: texte.maxCharsWarningMessage,
            footerText: texte.footerText,
            companyLink: libraryFromState.config.chat?.companyLink,
            targetLanguage: libraryFromState.config.chat?.targetLanguage,
            // Konvertiere character Array zu String (mit Komma verbunden)
            character: characterArrayToString(libraryFromState.config.chat?.character),
            socialContext: libraryFromState.config.chat?.socialContext,
            genderInclusive: libraryFromState.config.chat?.genderInclusive,
            // Konvertiere userPreferences.character Array zu String
            userPreferences: libraryFromState.config.chat?.userPreferences 
              ? {
                  ...libraryFromState.config.chat.userPreferences,
                  character: characterArrayToString(libraryFromState.config.chat.userPreferences.character),
                }
              : undefined,
          },
        }
        if (!cancelled) {
          setCfg(configFromState)
          setLoading(false)
        }
        return
      }

      // Fallback: API-Call für nicht-öffentliche Libraries oder wenn nicht im State
      try {
        const res = await fetch(`/api/chat/${encodeURIComponent(libraryId)}/config`, {
          cache: 'no-store',
          headers: {
            'Accept-Language': locale,
          },
        })
        if (!res.ok) {
          throw new Error(`Fehler beim Laden der Chat-Konfiguration: ${res.statusText}`)
        }
        const data = (await res.json()) as ChatConfigResponse
        if (!cancelled) {
          setCfg(data)
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Unbekannter Fehler')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [libraryId, libraries, locale])

  return { cfg, loading, error }
}




