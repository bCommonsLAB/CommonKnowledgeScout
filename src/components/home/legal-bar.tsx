'use client'

import * as React from "react"
import Link from "next/link"
import { useTranslation } from "@ks/i18n/react"

/** Hoehe der Zeile fuer den Galerie-Rahmen (`useGalleryMode` zieht sie ab). */
const HOEHE_VARIABLE = '--ks-fusszeile-hoehe'

/**
 * Schmale Rechtszeile fuer alle oeffentlichen Ansichten einer Library
 * (`/explore/*`, Startseite einer eigenen Domain).
 *
 * Dort entfaellt die grosse KnowledgeScout-Fusszeile, weil die Galerie bzw.
 * die Website den Platz braucht. Impressum, Datenschutz und der KI-Hinweis
 * muessen aber auf jeder oeffentlichen Seite erreichbar sein — unabhaengig
 * davon, ob die Library eigene Fusszeilen-Seiten angelegt hat. Die Zeile
 * kommt deshalb von der Anwendung und laesst sich je Library nicht abschalten;
 * eigene Fusszeilen-Seiten der Website erscheinen zusaetzlich darueber.
 *
 * Der Galerie-Rahmen rechnet seine Hoehe bis zur Fensterunterkante. Damit die
 * Zeile darunter sichtbar bleibt, meldet sie ihre Hoehe als CSS-Variable.
 */
export function LegalBar() {
  const { t } = useTranslation()
  const ref = React.useRef<HTMLElement>(null)

  React.useEffect(() => {
    const el = ref.current
    if (!el) return
    const root = document.documentElement
    const melden = () => {
      root.style.setProperty(HOEHE_VARIABLE, `${el.offsetHeight}px`)
      window.dispatchEvent(new Event('resize'))
    }
    melden()
    const beobachter = new ResizeObserver(melden)
    beobachter.observe(el)
    return () => {
      beobachter.disconnect()
      root.style.removeProperty(HOEHE_VARIABLE)
    }
  }, [])

  const linkClass = "whitespace-nowrap hover:text-foreground hover:underline"

  return (
    <footer ref={ref} className="border-t bg-muted/30 px-4 py-2 text-xs text-muted-foreground">
      <div className="mx-auto flex max-w-6xl flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <nav aria-label={t('footer.legalNotice')} className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>{t('footer.operatedBy')}</span>
          <Link href="/info?type=impressum" className={linkClass}>{t('footer.imprint')}</Link>
          <Link href="/info?type=datenschutz" className={linkClass}>{t('footer.privacy')}</Link>
          <Link href="/info?type=rechtliche-hinweise" className={linkClass}>{t('footer.terms')}</Link>
        </nav>
        <p>{t('footer.aiNote')}</p>
      </div>
    </footer>
  )
}
