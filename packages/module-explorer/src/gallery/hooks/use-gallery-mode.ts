'use client'

import { useEffect, useRef } from 'react'
import { useGalleryNavigation } from '../contexts/gallery-navigation-context'
import { nextParamsForMode, readGalleryMode, type GalleryMode } from '../lib/mode-params'

export type { GalleryMode }

/**
 * Welche Ansicht die Galerie zeigt (site | gallery | story) und wie man wechselt.
 *
 * Seit M4f ohne `next/navigation`: Das Vokabular (welche Parameter ein Wechsel
 * setzt und wegraeumt) liegt in `lib/gallery/mode-params.ts`; wohin die
 * Parameter gehen, sagt die Adressierung (`applyModeParams`). Die
 * Hoehenberechnung des Rahmens bleibt hier — sie ist reines DOM.
 *
 * @param defaultMode Ansicht, wenn kein expliziter `view`/`mode`-Query-Parameter
 *   gesetzt ist. Fuer Libraries mit eigener Website (`siteEnabled`) uebergibt die
 *   Explore-Seite `'site'`, damit der Slug direkt die Landingpage zeigt statt der Galerie.
 */
export function useGalleryMode(defaultMode: GalleryMode = 'gallery') {
  const navigation = useGalleryNavigation()
  const mode = readGalleryMode(navigation.params, defaultMode)

  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const updateHeight = () => {
      if (!containerRef.current) return

      // Scrollt die Webseite mit dem Fenster (`seiten-scroll.tsx`), waechst der
      // Rahmen mit seinem Inhalt. Eine feste Hoehe liesse den Inhalt ueber den
      // Rahmen hinaus laufen — ueber die Rechtszeile darunter.
      if (containerRef.current.dataset.fensterScroll === 'ja') {
        containerRef.current.style.height = ''
        containerRef.current.style.maxHeight = ''
        return
      }

      // D11b (Owner 02.10., „unten bleibt ein Rand"): Die Hoehe wird ab der
      // tatsaechlichen Oberkante des Rahmens gerechnet, nicht aus Navigation
      // plus pauschalem Sicherheitsabstand (115 px) — der liess je nach Kopf
      // bis zu 90 px ungenutzt. Unten bleibt nur der Innenabstand der Seite.
      const oben = containerRef.current.getBoundingClientRect().top
      const seite = containerRef.current.parentElement?.parentElement
      const unten = seite ? parseFloat(getComputedStyle(seite).paddingBottom) || 0 : 0
      // Rechtszeile der Anwendung unter dem Rahmen (Impressum/Datenschutz):
      // Ihre Hoehe steht in `--ks-fusszeile-hoehe`. Ohne Abzug fuellte der
      // Rahmen das Fenster bis zur Unterkante, und die Zeile liess sich nie
      // ins Bild scrollen. Ist die Variable nicht gesetzt (Embed, interne
      // Galerie), gibt es keine Zeile — dann ist 0 der richtige Wert.
      const fussWert = getComputedStyle(document.documentElement).getPropertyValue('--ks-fusszeile-hoehe').trim()
      const fuss = fussWert === '' ? 0 : parseFloat(fussWert)
      if (Number.isNaN(fuss)) console.error(`[useGalleryMode] --ks-fusszeile-hoehe ungueltig: "${fussWert}"`)
      const availableHeight = Math.max(240, Math.floor(window.innerHeight - oben - unten - (Number.isNaN(fuss) ? 0 : fuss)))

      containerRef.current.style.height = `${availableHeight}px`
      containerRef.current.style.maxHeight = `${availableHeight}px`
    }

    // Initial nach dem Mount und nach Moduswechsel (site/gallery/story) berechnen
    requestAnimationFrame(() => requestAnimationFrame(updateHeight))

    // D12w (Owner 04.10., „unten ein Band"): Die Oberkante wandert, wenn die
    // TopNav beim Scrollen ausblendet (padding-top 64 → 0 mit Transition) —
    // die beim Laden gerechnete Hoehe blieb stehen, unten fehlten 64 px.
    // Darum auch beim Scrollen (rAF-gedrosselt) und nach jeder Transition
    // neu rechnen; `resize` wie bisher.
    let angefordert = 0
    const planen = () => {
      if (angefordert) return
      angefordert = requestAnimationFrame(() => {
        angefordert = 0
        updateHeight()
      })
    }
    window.addEventListener('resize', planen)
    window.addEventListener('scroll', planen, { passive: true })
    document.addEventListener('transitionend', planen, true)
    return () => {
      window.removeEventListener('resize', planen)
      window.removeEventListener('scroll', planen)
      document.removeEventListener('transitionend', planen, true)
      if (angefordert) cancelAnimationFrame(angefordert)
    }
  }, [mode])

  /**
   * `extra`: Adress-Parameter, die der Wechsel mitnimmt — z. B. die
   * Rangliste (`starred=1&sort=stars`) vom Banner der Website (F3).
   */
  const setMode = (newMode: GalleryMode, extra?: Record<string, string>) => {
    console.log('[useGalleryMode] 🔄 setMode aufgerufen:', {
      newMode,
      currentMode: mode,
      currentSearchParams: navigation.params.toString(),
      docParam: navigation.params.get('doc'),
      timestamp: new Date().toISOString(),
    })

    // Startseite, Inhalte und Story teilen sich dieselbe Gallery-Ansicht.
    // Das Vokabular raeumt die konkurrierenden Parameter weg, damit die
    // Adresse eindeutig bleibt; ob ein Verlaufseintrag entsteht, entscheidet
    // die Adressierung nach Route.
    const next = nextParamsForMode(navigation.params, newMode, defaultMode)
    for (const [key, value] of Object.entries(extra ?? {})) next.set(key, value)
    console.log('[useGalleryMode] 🧭 Ansicht wechseln:', { newMode, paramsNachher: next.toString() })
    navigation.applyModeParams(next)
  }

  return { mode, setMode, containerRef }
}
