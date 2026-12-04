/**
 * Hook für die Verwaltung des Story-Kontexts (Sprache, Perspektive, Sozialkontext).
 * 
 * Verwaltet die Werte über Jotai Atoms für einfaches State-Management
 * innerhalb der Anwendung.
 * 
 * Im anonymen Modus werden die Werte im localStorage gespeichert,
 * damit sie beim Neuladen erhalten bleiben.
 */

'use client'

import { useAtom } from 'jotai'
import { useEffect, useMemo, useRef } from 'react'
import { useUser } from '@/lib/auth/client'
import {
  type TargetLanguage,
  type Character,
  type SocialContext,
  type AccessPerspective,
  type LlmModelId,
  TARGET_LANGUAGE_VALUES,
  CHARACTER_VALUES,
  SOCIAL_CONTEXT_VALUES,
  ACCESS_PERSPECTIVE_VALUES,
  TARGET_LANGUAGE_DEFAULT,
  CHARACTER_DEFAULT,
  SOCIAL_CONTEXT_DEFAULT,
  ACCESS_PERSPECTIVE_DEFAULT,
  LLM_MODEL_DEFAULT,
  TARGET_LANGUAGE_LABELS,
  normalizeCharacterToArray,
  normalizeAccessPerspectiveToArray,
} from '@/lib/chat/constants'
import {
  storyTargetLanguageAtom,
  storyCharacterAtom,
  storySocialContextAtom,
  storyAccessPerspectiveAtom,
  storyLlmModelAtom,
} from '@/atoms/story-context-atom'
import { useTranslation } from '@ks/i18n/react'

const STORAGE_KEY_PREFIX = 'story-context-'

// Globale Refs für einmaliges Laden (geteilt über alle Hook-Instanzen)
const loadedStorageKeys = new Set<string>()

/**
 * Hook für localStorage-Persistenz im anonymen Modus
 * 
 * WICHTIG: Speichert NICHT automatisch - nur beim Laden werden Werte gelesen.
 * Speichern muss manuell ausgelöst werden (z.B. beim Schließen des Dialogs).
 * 
 * Da die Atoms bereits mit localStorage-Werten initialisiert werden,
 * müssen wir hier nur noch einmal prüfen, ob Werte aktualisiert werden müssen
 * (für den Fall, dass localStorage später verfügbar wird oder sich ändert).
 */
function useLocalStorageSync<T extends TargetLanguage | Character[] | SocialContext | AccessPerspective[] | LlmModelId>(
  atom: typeof storyTargetLanguageAtom | typeof storyCharacterAtom | typeof storySocialContextAtom | typeof storyAccessPerspectiveAtom | typeof storyLlmModelAtom,
  storageKey: string,
  defaultValue: T,
  isAnonymous: boolean
): [T, (value: T) => void] {
  const [value, setValue] = useAtom(atom)
  
  // Cast zu T, da die Atoms die richtigen Typen haben
  const typedValue = value as T
  const typedSetValue = setValue as (value: T) => void
  
  // Beim Laden: Werte aus localStorage lesen (nur im anonymen Modus, nur einmal pro Key)
  // WICHTIG: Die Atoms werden bereits mit localStorage-Werten initialisiert,
  // aber wir prüfen hier nochmal für den Fall, dass localStorage später verfügbar wird
  useEffect(() => {
    if (!isAnonymous || loadedStorageKeys.has(storageKey)) return
    
    try {
      const stored = localStorage.getItem(storageKey)
      if (stored) {
        const parsed = JSON.parse(stored)
        // Für Character und AccessPerspective: Normalisiere zu Array (Backward-Compatibility)
        // Für llmModel: Stelle sicher, dass es ein String ist (oder leerer String als Default)
        let normalized: T
        if (storageKey.includes('character')) {
          normalized = normalizeCharacterToArray(parsed) as T
        } else if (storageKey.includes('accessPerspective')) {
          normalized = normalizeAccessPerspectiveToArray(parsed) as T
        } else if (storageKey.includes('llmModel')) {
          // Stelle sicher, dass llmModel immer ein String ist (kann leer sein)
          normalized = (typeof parsed === 'string' ? parsed : '') as T
        } else {
          normalized = parsed as T
        }
        
        // Nur setzen, wenn der Wert anders ist (verhindert unnötige Updates)
        // Für Arrays: Deep-Vergleich
        const isEqual = Array.isArray(normalized) && Array.isArray(typedValue)
          ? JSON.stringify(normalized) === JSON.stringify(typedValue)
          : normalized === typedValue
        
        if (!isEqual) {
          console.log(`[StoryContext] Lade ${storageKey} aus localStorage (useEffect):`, normalized)
          typedSetValue(normalized as T)
        }
      }
      loadedStorageKeys.add(storageKey) // Markiere als geladen
    } catch (error) {
      console.error(`[StoryContext] Fehler beim Laden von ${storageKey} aus localStorage:`, error)
      loadedStorageKeys.add(storageKey) // Markiere auch bei Fehler als geladen
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAnonymous, storageKey])
  
  return [typedValue, typedSetValue]
}

/**
 * Speichere alle StoryContext-Werte im localStorage
 * 
 * WICHTIG: Speichert für alle Benutzer (anonym und eingeloggt), damit die Perspektivwahl
 * beim nächsten Besuch erhalten bleibt. Für eingeloggte Benutzer könnten die Werte
 * später auch in der Datenbank gespeichert werden, aber localStorage ist schneller
 * und funktioniert sofort.
 */
export function saveStoryContextToLocalStorage(
  targetLanguage: TargetLanguage,
  character: Character[],
  socialContext: SocialContext,
  accessPerspective: AccessPerspective[],
  llmModel: LlmModelId,
  isAnonymous: boolean
): void {
  // WICHTIG: Speichere für alle Benutzer, nicht nur anonyme
  // Die isAnonymous-Parameter wird behalten für zukünftige Erweiterungen (z.B. DB-Speicherung)
  if (typeof window === 'undefined') return
  
  try {
    const previousTargetLanguage = localStorage.getItem(`${STORAGE_KEY_PREFIX}targetLanguage`)
    const previousPerspectiveSet = localStorage.getItem('story-perspective-set') === 'true'
    
    localStorage.setItem(`${STORAGE_KEY_PREFIX}targetLanguage`, JSON.stringify(targetLanguage))
    localStorage.setItem(`${STORAGE_KEY_PREFIX}character`, JSON.stringify(character))
    localStorage.setItem(`${STORAGE_KEY_PREFIX}socialContext`, JSON.stringify(socialContext))
    localStorage.setItem(`${STORAGE_KEY_PREFIX}accessPerspective`, JSON.stringify(accessPerspective))
    localStorage.setItem(`${STORAGE_KEY_PREFIX}llmModel`, JSON.stringify(llmModel))
    
    // Setze Flag, dass Perspektive gesetzt wurde (falls noch nicht gesetzt)
    if (!previousPerspectiveSet) {
      localStorage.setItem('story-perspective-set', 'true')
      console.log('[StoryContext] Flag "story-perspective-set" gesetzt')
    }
    
    console.log('[StoryContext] Speichere Werte in localStorage:', {
      targetLanguage,
      previousTargetLanguage: previousTargetLanguage ? JSON.parse(previousTargetLanguage) : null,
      character,
      socialContext,
      accessPerspective,
      llmModel,
      isAnonymous,
      perspectiveSet: true,
    })
  } catch (error) {
    console.error('[StoryContext] Fehler beim Speichern in localStorage:', error)
  }
}

/**
 * Speichert NUR die Zielsprache sofort im localStorage.
 *
 * Hintergrund (Befund 29.09.2026): Der Sync-Effekt in useStoryContext setzt das
 * Atom bei jedem Mount auf den gespeicherten Wert zurueck. Wer auf der
 * Perspektive-Seite die Sprache aendert und ohne den Start-Knopf zurueckgeht,
 * verlor die Aenderung deshalb wieder. Die Sprachwahl gilt daher ab dem
 * Moment der Auswahl, nicht erst beim Speichern der ganzen Perspektive.
 */
export function persistStoryTargetLanguage(targetLanguage: TargetLanguage): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY_PREFIX + 'targetLanguage', JSON.stringify(targetLanguage))
  } catch (error) {
    console.error('[StoryContext] Fehler beim Speichern der Zielsprache in localStorage:', error)
  }
}

/**
 * Rückgabewert des Hooks mit aktuellen Werten und Settern.
 */
export interface UseStoryContextReturn {
  /** Aktuelle Zielsprache */
  targetLanguage: TargetLanguage;
  /** Setter für Zielsprache */
  setTargetLanguage: (value: TargetLanguage) => void;
  /** Aktuelle Charaktere/Perspektiven (Array mit max. 3 Werten) */
  character: Character[];
  /** Setter für Charaktere */
  setCharacter: (value: Character[]) => void;
  /** Aktuelle Zugangsperspektiven (Array mit max. 3 Werten) */
  accessPerspective: AccessPerspective[];
  /** Setter für Zugangsperspektiven */
  setAccessPerspective: (value: AccessPerspective[]) => void;
  /** Aktueller Sozialer Kontext */
  socialContext: SocialContext;
  /** Setter für Sozialen Kontext */
  setSocialContext: (value: SocialContext) => void;
  /** Aktuelles LLM-Modell */
  llmModel: LlmModelId;
  /** Setter für LLM-Modell */
  setLlmModel: (value: LlmModelId) => void;
  /** Labels für alle verfügbaren Sprachen */
  targetLanguageLabels: Record<TargetLanguage, string>;
  /** Labels für alle verfügbaren Charaktere */
  characterLabels: Record<Character, string>;
  /** Labels für alle verfügbaren Zugangsperspektiven */
  accessPerspectiveLabels: Record<AccessPerspective, string>;
  /** Labels für alle verfügbaren Sozialkontexte */
  socialContextLabels: Record<SocialContext, string>;
}

/**
 * Hook für die Verwaltung des Story-Kontexts über Jotai Atoms.
 * 
 * Die Werte werden in Jotai Atoms gespeichert und können von
 * mehreren Komponenten gemeinsam genutzt werden.
 * 
 * Im anonymen Modus werden die Werte zusätzlich im localStorage gespeichert,
 * damit sie beim Neuladen erhalten bleiben.
 * 
 * @returns Objekt mit aktuellen Werten, Settern und Labels
 */
/**
 * Konvertiert eine Locale (aus i18n) zu einer TargetLanguage (für Chat)
 * 
 * Mapping von UI-Locale zu Chat-Zielsprache
 * Unterstützt alle verfügbaren Zielsprachen
 */
function localeToTargetLanguage(locale: string): TargetLanguage {
  const mapping: Record<string, TargetLanguage> = {
    // UI-Locales zu Chat-Zielsprachen
    de: 'de',
    en: 'en',
    it: 'it',
    fr: 'fr',
    es: 'es',
    // Weitere Mappings für Browser-Locales
    pt: 'pt',
    nl: 'nl',
    no: 'no',
    da: 'da',
    sv: 'sv',
    fi: 'fi',
    pl: 'pl',
    cs: 'cs',
    hu: 'hu',
    ro: 'ro',
    bg: 'bg',
    el: 'el',
    tr: 'tr',
    ru: 'ru',
    uk: 'uk',
    zh: 'zh',
    ko: 'ko',
    ja: 'ja',
    hr: 'hr',
    sr: 'sr',
    bs: 'bs',
    sl: 'sl',
    sk: 'sk',
    lt: 'lt',
    lv: 'lv',
    et: 'et',
    id: 'id',
    ms: 'ms',
    hi: 'hi',
    sw: 'sw',
    yo: 'yo',
    zu: 'zu',
  }
  return mapping[locale] || TARGET_LANGUAGE_DEFAULT
}

export function useStoryContext(): UseStoryContextReturn {
  const { t, locale } = useTranslation()
  // Prüfe, ob Benutzer anonym ist
  const { isSignedIn } = useUser()
  const isAnonymous = !isSignedIn
  
  // Bestimme Default basierend auf aktueller UI-Sprache
  const defaultTargetLanguage = useMemo(() => {
    return localeToTargetLanguage(locale)
  }, [locale])
  
  // Verwende localStorage-Persistenz im anonymen Modus
  const [targetLanguage, setTargetLanguage] = useLocalStorageSync(
    storyTargetLanguageAtom,
    `${STORAGE_KEY_PREFIX}targetLanguage`,
    defaultTargetLanguage,
    isAnonymous
  )
  
  // Synchronisiere targetLanguage mit UI-Sprache beim ersten Laden
  // WICHTIG: Überschreibe NICHT die gespeicherte Sprache, wenn die Perspektive bereits gesetzt wurde
  const isInitialMount = useRef(true)
  useEffect(() => {
    if (typeof window === 'undefined') return
    
    try {
      const stored = localStorage.getItem(`${STORAGE_KEY_PREFIX}targetLanguage`)
      const perspectiveSet = localStorage.getItem('story-perspective-set') === 'true'
      const uiLanguage = localeToTargetLanguage(locale)
      
      console.log('[StoryContext] useEffect targetLanguage Sync Check:', {
        stored: stored ? JSON.parse(stored) : null,
        perspectiveSet,
        uiLanguage,
        currentTargetLanguage: targetLanguage,
        locale,
        isInitialMount: isInitialMount.current,
      })
      
      if (!stored) {
        // Kein gespeicherter Wert: Setze auf aktuelle UI-Sprache
        if (targetLanguage !== uiLanguage) {
          console.log('[StoryContext] Kein gespeicherter Wert - setze auf UI-Sprache:', uiLanguage)
          setTargetLanguage(uiLanguage)
        }
      } else if (isInitialMount.current) {
        // Beim ersten Mount: Prüfe ob die Perspektive bereits gesetzt wurde
        const storedValue = JSON.parse(stored) as TargetLanguage
        
        if (perspectiveSet) {
          // Perspektive wurde bereits gesetzt - verwende gespeicherten Wert, überschreibe NICHT
          console.log('[StoryContext] Perspektive bereits gesetzt - verwende gespeicherte Sprache:', storedValue, '(UI-Sprache würde sein:', uiLanguage, ')')
          if (targetLanguage !== storedValue) {
            console.log('[StoryContext] Synchronisiere targetLanguage mit gespeichertem Wert:', storedValue)
            setTargetLanguage(storedValue)
          }
        } else {
          // Perspektive noch nicht gesetzt - prüfe ob gespeicherter Wert mit UI-Sprache übereinstimmt
          if (storedValue !== uiLanguage && targetLanguage === storedValue) {
            // Gespeicherter Wert entspricht nicht der aktuellen UI-Sprache
            // Aktualisiere auf UI-Sprache (nur wenn Perspektive noch nicht gesetzt wurde)
            console.log('[StoryContext] Perspektive noch nicht gesetzt - aktualisiere auf UI-Sprache:', uiLanguage, '(gespeichert war:', storedValue, ')')
            setTargetLanguage(uiLanguage)
          } else {
            console.log('[StoryContext] Gespeicherter Wert wird beibehalten:', storedValue, '(UI-Sprache:', uiLanguage, ')')
          }
        }
        isInitialMount.current = false
      }
    } catch (error) {
      console.error('[StoryContext] Fehler beim Synchronisieren der targetLanguage:', error)
    }
  }, [locale, targetLanguage, setTargetLanguage])
  
  const [character, setCharacter] = useLocalStorageSync(
    storyCharacterAtom,
    `${STORAGE_KEY_PREFIX}character`,
    CHARACTER_DEFAULT,
    isAnonymous
  )
  
  const [socialContext, setSocialContext] = useLocalStorageSync(
    storySocialContextAtom,
    `${STORAGE_KEY_PREFIX}socialContext`,
    SOCIAL_CONTEXT_DEFAULT,
    isAnonymous
  )

  const [accessPerspective, setAccessPerspective] = useLocalStorageSync(
    storyAccessPerspectiveAtom,
    `${STORAGE_KEY_PREFIX}accessPerspective`,
    ACCESS_PERSPECTIVE_DEFAULT,
    isAnonymous
  )

  const [llmModel, setLlmModel] = useLocalStorageSync(
    storyLlmModelAtom,
    `${STORAGE_KEY_PREFIX}llmModel`,
    LLM_MODEL_DEFAULT,
    isAnonymous
  )

  // Validiere llmModel und lade Default-Modell wenn nötig
  useEffect(() => {
    if (typeof window === 'undefined') return
    
    async function validateAndLoadDefaultModel() {
      try {
        console.log('[useStoryContext] Validiere llmModel:', llmModel)
        // WICHTIG: In Prod kann `/api/llm-models` durch Clerk-Middleware für anonyme Nutzer als 404 maskiert werden.
        // Daher nutzen wir eine explizit öffentliche Route unter `/api/public/*`.
        const res = await fetch('/api/public/llm-models')
        if (!res.ok) {
          console.error('[useStoryContext] Fehler beim Laden der Modelle:', res.status)
          return
        }
        const models = await res.json()
        
        if (models.length === 0) {
          console.warn('[useStoryContext] Keine Modelle in der Datenbank gefunden')
          return
        }
        
        const defaultModel = models[0] // Erstes Modell nach Sortierung (niedrigste order-Nummer)
        
        // Immer modelId verwenden (OpenRouter-Name), nie _id
        const defaultModelId = (defaultModel as { modelId?: string }).modelId
        if (!defaultModelId) {
          console.error('[useStoryContext] Default-Modell hat keine modelId:', defaultModel)
          return
        }

        // Wenn llmModel leer ist, setze Default-Modell
        if (!llmModel) {
          console.log('[useStoryContext] llmModel ist leer, setze Default-Modell:', defaultModelId)
          setLlmModel(defaultModelId)
          return
        }
        
        // Prüfe, ob der gespeicherte Wert eine gültige modelId ist (OpenRouter-Name, z. B. google/gemini-…)
        const isValidModel = models.some((m: { modelId?: string }) => m.modelId === llmModel)

        if (!isValidModel) {
          // Migration: ältere Clients haben fälschlich MongoDB-_id in localStorage gespeichert (siehe perspective-page-content).
          // Wenn der gespeicherte String einem Dokument-_id entspricht, auf canonical modelId mappen und persistieren.
          const rowWithMongoId = models.find(
            (m: { _id?: string; modelId?: string }) =>
              typeof m._id === 'string' &&
              m._id === llmModel &&
              typeof m.modelId === 'string' &&
              m.modelId.trim().length > 0
          )
          if (rowWithMongoId?.modelId) {
            const canonical = rowWithMongoId.modelId.trim()
            console.warn(
              '[useStoryContext] Migriere llmModel von Mongo _id zu modelId:',
              llmModel,
              '->',
              canonical
            )
            setLlmModel(canonical)
            try {
              localStorage.setItem(`${STORAGE_KEY_PREFIX}llmModel`, JSON.stringify(canonical))
            } catch (persistErr) {
              console.error('[useStoryContext] localStorage nach llmModel-Migration:', persistErr)
            }
            return
          }

          console.warn('[useStoryContext] Gespeichertes Modell ist keine gültige modelId:', llmModel)
          console.log('[useStoryContext] Wechsle auf Default-Modell:', defaultModelId)
          setLlmModel(defaultModelId)
          try {
            localStorage.setItem(`${STORAGE_KEY_PREFIX}llmModel`, JSON.stringify(defaultModelId))
          } catch (persistErr) {
            console.error('[useStoryContext] localStorage nach Default llmModel:', persistErr)
          }
        } else {
          console.log('[useStoryContext] Modell ist gültig:', llmModel)
        }
      } catch (error) {
        console.error('[useStoryContext] Fehler beim Validieren/Laden des Modells:', error)
      }
    }
    
    validateAndLoadDefaultModel()
    // Bei JEDEM Wechsel pruefen, nicht nur beim Mount (Befund 01.12.2026): Das Profil einer
    // angemeldeten Person setzt sein gemerktes Modell erst NACH dem Mount — ein dort stehendes,
    // inzwischen abgeschaltetes Modell blieb sonst in der Anzeige stehen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [llmModel])

  // Übersetzte Labels für Character
  const characterLabels = useMemo(() => {
    const labels: Record<Character, string> = {} as Record<Character, string>
    for (const char of CHARACTER_VALUES) {
      labels[char] = t(`chat.characterLabels.${char}`)
    }
    return labels
  }, [t])

  // Übersetzte Labels für AccessPerspective
  const accessPerspectiveLabels = useMemo(() => {
    const labels: Record<AccessPerspective, string> = {} as Record<AccessPerspective, string>
    for (const ap of ACCESS_PERSPECTIVE_VALUES) {
      labels[ap] = t(`chat.accessPerspectiveLabels.${ap}`)
    }
    return labels
  }, [t])

  // Übersetzte Labels für SocialContext
  const socialContextLabels = useMemo(() => {
    const labels: Record<SocialContext, string> = {} as Record<SocialContext, string>
    for (const ctx of SOCIAL_CONTEXT_VALUES) {
      labels[ctx] = t(`chat.socialContextLabels.${ctx}`)
    }
    return labels
  }, [t])

  // Übersetzte Labels für TargetLanguage
  const targetLanguageLabels = useMemo(() => {
    const labels: Record<TargetLanguage, string> = {} as Record<TargetLanguage, string>
    for (const lang of TARGET_LANGUAGE_VALUES) {
      // Versuche Übersetzung, falls nicht vorhanden verwende Fallback-Label
      const translated = t(`chat.languageLabels.${lang}`)
      // Wenn Übersetzung fehlt (zurückgegebener Wert ist der Key), verwende Fallback
      labels[lang] = translated === `chat.languageLabels.${lang}` 
        ? (TARGET_LANGUAGE_LABELS[lang] || lang)
        : translated
    }
    return labels
  }, [t])

  // Stelle sicher, dass llmModel immer einen Wert hat (auch wenn leer)
  const safeLlmModel = llmModel || ''
  
  console.log('[useStoryContext] Rückgabe:', {
    llmModel,
    safeLlmModel,
    hasLlmModel: !!llmModel,
  })
  
  return {
    targetLanguage,
    setTargetLanguage,
    character,
    setCharacter,
    accessPerspective,
    setAccessPerspective,
    socialContext,
    setSocialContext,
    llmModel: safeLlmModel,
    setLlmModel,
    targetLanguageLabels,
    characterLabels,
    accessPerspectiveLabels,
    socialContextLabels,
  };
}

