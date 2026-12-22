"use client"

/**
 * Fragen- oder Themen-Sektion fuer Besucher ohne Teilnahme (Welle BR8,
 * Owner-Entscheid 21.12.2026): Wer die Website eines Wir-Raums ueber den Link
 * sieht, liest den Text der Sektion, stellt aber keine Fragen an den Bestand.
 * Statt Eingabefeld, Beispielfragen, Teppich oder Inhaltsverzeichnis steht ein
 * Hinweis; der Gastgeber reicht den Anmelde-Knopf herein (das Paket kennt
 * keinen Auth-Anbieter). Bereits Angemeldete ohne Teilnahme bekommen keinen Knopf.
 */

import * as React from "react"
import { useTranslation } from "@ks/i18n/react"
import { cn } from "@ks/util"
import {
  type HeadingCase,
  type WebsiteSection,
  storyBloecke,
  OLDIES_THEME,
  type SiteThemeResolved,
  type WebsiteNavigation,
  KICKER_CLASS,
  surfaceStyle,
  SECTION_WIDTH,
} from ".."
import { SectionContent } from "./section-content"

export interface WebsiteFragenNurTeilnehmendeProps {
  section: WebsiteSection
  headingCase?: HeadingCase
  theme?: SiteThemeResolved
  /** Anmelde-Knopf des Gastgebers; fehlt, wenn die Person schon angemeldet ist. */
  anmelden?: React.ReactNode
  /** Wege aus dem Text der Sektion (Link-Sicht: nur Seiten). */
  navigation?: WebsiteNavigation
}

export function WebsiteFragenNurTeilnehmende({
  section,
  headingCase = "capitalize",
  theme = OLDIES_THEME,
  anmelden,
  navigation,
}: WebsiteFragenNurTeilnehmendeProps): React.ReactElement {
  const { t } = useTranslation()
  const flaeche = surfaceStyle(section.bg, theme)
  // Story: Text vor und nach dem Fragen-Block, ohne die Beispielfragen. Themen: nur der Hinweis —
  // das Inhaltsverzeichnis zeigt Facettenwerte des Bestands (Owner-Pruefpunkt BR8).
  const { vor, nach } = React.useMemo(
    () => (section.layout === "story" ? storyBloecke(section) : { vor: [], nach: [] }),
    [section],
  )
  return (
    <section
      className={cn("px-4 py-10 sm:px-6 sm:py-14", flaeche.className)}
      style={flaeche.style}
      data-website-fragen-nur-teilnehmende
    >
      <div className={SECTION_WIDTH}>
        {section.kicker && <p className={KICKER_CLASS}>{section.kicker}</p>}
        {vor.length > 0 && <SectionContent blocks={vor} bg={section.bg} headingCase={headingCase} theme={theme} navigation={navigation} />}
        <div className="my-6 rounded-xl bg-white p-5 text-slate-800 shadow-sm">
          <p className="text-base">{t("explore.fragenNurTeilnehmende")}</p>
          {anmelden && <div className="mt-4">{anmelden}</div>}
        </div>
        {nach.length > 0 && <SectionContent blocks={nach} bg={section.bg} headingCase={headingCase} theme={theme} navigation={navigation} />}
      </div>
    </section>
  )
}
