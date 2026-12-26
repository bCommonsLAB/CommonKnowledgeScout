"use client"

/**
 * Tuerschild an der Stelle geschuetzter Abschnitte (Owner 25.12.2026): Wer keinen
 * Zugang hat, liest hier, dass es weitergeht, und kann anfragen. Den Knopf reicht
 * der Gastgeber herein (das Paket kennt keinen Auth-Anbieter); ohne ihn — Embed,
 * Archiv-Vorschau — bleibt der Satz.
 */

import * as React from "react"
import { Lock } from "lucide-react"
import { useTranslation } from "@ks/i18n/react"
import { cn } from "@ks/util"
import { OLDIES_THEME, SECTION_WIDTH, surfaceStyle, type SiteThemeResolved, type WebsiteSection } from ".."

export function WebsiteTuerschild({ section, theme = OLDIES_THEME, knopf }: {
  section: WebsiteSection
  theme?: SiteThemeResolved
  knopf?: React.ReactNode
}): React.ReactElement {
  const { t } = useTranslation()
  const flaeche = surfaceStyle(section.bg, theme)
  return (
    <section className={cn("px-4 py-10 sm:px-6 sm:py-14", flaeche.className)} style={flaeche.style} data-website-tuerschild>
      <div className={SECTION_WIDTH}>
        <div className="flex flex-col items-start gap-4 rounded-xl border border-slate-200 bg-white p-6 text-slate-800 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <Lock className="mt-1 h-5 w-5 shrink-0 text-[color:var(--site-accent-ink)]" aria-hidden />
            <div>
              <p className="text-lg font-semibold">{t("explore.tuerschildTitel")}</p>
              <p className="text-base">{t("explore.tuerschildText")}</p>
            </div>
          </div>
          {knopf && <div className="shrink-0">{knopf}</div>}
        </div>
      </div>
    </section>
  )
}
