"use client"

/**
 * Rahmen der Story-Sektion (Welle N1, Plan website-story-sektion): die Karte
 * auf der Flaeche der Sektion mit der Status-Plakette, dem Markdown VOR dem Block `questions`, der Fragebox,
 * dem Chat und dem Markdown DANACH darunter. Der Chat selbst kommt als Kinder vom
 * Live-Baustein (`website-story-sektion.tsx`); ohne Kinder (Archiv-Vorschau,
 * kein Slot) stehen die Fragen als Liste mit Hinweis.
 *
 * Die Karte ist immer weiss mit dunkler Schrift (wie `box kind=card`), die
 * Flaeche dahinter kommt aus dem Design-Profil; Akzente nur ueber `--site-*`.
 */

import * as React from "react"
import { X } from "lucide-react"
import { useTranslation } from "@ks/i18n/react"
import {
  type HeadingCase,
  type WebsiteSection,
  storyBloecke,
  OLDIES_THEME,
  type SiteThemeResolved,
  KICKER_CLASS,
  surfaceStyle,
  SECTION_WIDTH,
} from ".."
import { SectionContent } from "./section-content"
import { cn } from "@ks/util"
import { StoryVorschau } from "./website-story-kacheln"

export { StoryFragenKacheln } from "./website-story-kacheln"

export interface WebsiteStorySektionRahmenProps {
  section: WebsiteSection
  headingCase?: HeadingCase
  theme?: SiteThemeResolved
  /** Status-Plakette, klein ueber dem Markdown der Sektion. */
  status?: React.ReactNode
  /** Der Chat (Kacheln, Konversation, Eingabe). Ohne Kinder: Vorschau mit den Fragen als Liste. */
  children?: React.ReactNode
  /**
   * Teppich der Dokumente (Plan `teppich-der-dokumente`, T2): eine Ebene hinter der Sektion, die
   * Wolke liegt hinter der Antwort (Owner 23.11.2026). Sie nimmt Klicks an, wo keine Karte liegt.
   */
  teppich?: React.ReactNode
  /** Graph-Ansicht: die Ebene des Teppichs liegt als eigene Seite ueber dem Bildschirm, der Vordergrund ruht (`ERKUNDEN`). */
  abgetaucht?: boolean
  /** Eine Frage laeuft: nur die Teile der Antwort sind verborgen, danach blenden sie ein. */
  fragt?: boolean
  /** Duerfen Ueberlagerungen am Bildschirm haengen (`useBildschirmFest`)? Ohne Angabe ja. */
  fest?: boolean
  /** Die Fragebox: ueber dem Chat, direkt unter dem Markdown der Sektion (R1, 24.11.2026). */
  eingabe?: React.ReactNode
  /**
   * Telefon (R3, 24.11.2026): Die Sektion liegt fest ueber dem Bildschirm — oben die Fragebox mit
   * Schliessen-Knopf, darunter nur Wolke und Antwort; Kopfzeile, Markdown und Legende ruhen.
   */
  vollbild?: boolean
  onVollbildZu?: () => void
}

/**
 * Mit Teppich ist die Antwort kein eigenes Fenster: kein Hintergrund, kein Rand, kein Schatten;
 * auch die Flaechen der Antwort werden durchsichtig, die Punktwolke liegt sichtbar dahinter
 * (Owner 22.11.2026). Klicks nimmt nur, was im Inhalt steht. Der waagrechte Innenabstand faellt
 * auf jeder Breite weg (Telefon R2, breit Owner 24.11.2026): keine Karte in der Karte, der Text
 * steht an der gemeinsamen linken Kante der Sektionen (`SECTION_WIDTH`).
 */
const TEPPICH_KARTE = "pointer-events-auto bg-transparent [&_[data-antwort]>div:last-child]:!px-0 [&_[data-antwort]_div]:!bg-transparent [&_[data-antwort]_div]:!shadow-none [&_[data-antwort]_div]:!border-transparent"

/**
 * Ruhiges Layout beim Fragen (Owner 23.11.2026: „es baut sich nach unten die Antwort auf"): Die
 * Zone der Antwort haelt den Platz der Wolke frei (`--teppich-platz`, gesetzt von `useTeppichHalt`),
 * die Seite waechst nur nach unten. Die Teile der Antwort blenden weich ein und aus.
 */
const TEPPICH_ZONE = "[&_[data-story-karten-modus]]:min-h-[var(--teppich-platz,0px)]"
/**
 * Die Antwort blendet fliessend ein, nicht auf einen Schlag (Owner 23.11.2026): erst der Text, kurz
 * danach die Karten. Als Animation, damit es auch gilt, wenn die Teile erst in diesem Moment entstehen
 * (ein Uebergang der Deckkraft greift bei frisch eingehaengten Elementen nicht).
 */
const ANTWORT_EIN = "@keyframes ks-antwort-ein{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}"
const ANTWORT_SICHTBAR = "[&_[data-story-antwort-kopf]]:[animation:ks-antwort-ein_1400ms_ease_both] [&_[data-antwort]]:[animation:ks-antwort-ein_1400ms_ease_both] [&_[data-story-karten]]:[animation:ks-antwort-ein_1400ms_ease_500ms_both] [&_[data-story-fruehere-fragen]]:[animation:ks-antwort-ein_1400ms_ease_500ms_both]"
/**
 * Erkunden (Owner 23.11.2026: „der Graph beginnt erst ab der Frage, was drueber ist, kann stehen
 * bleiben"): nur die Zone der Antwort weicht; gibt es noch keine, der ganze Vordergrund.
 */
const ERKUNDEN = "[&_[data-story-karten-modus]]:invisible [&:not(:has([data-story-karten-modus]))]:invisible"
/**
 * Solange die Animation laeuft — auch noch, wenn der Server schon fertig ist und die Belege landen —
 * bleibt JEDER Teil der Antwort verborgen, auch der Kopf „Antwort auf …" (Owner 25.12.2026: er
 * ueberlagerte die Botschaft der Wolke). `invisible` am Kopf, damit sein X keinen Fokus bekommt.
 */
const ANTWORT_VERBORGEN = "[&_[data-story-antwort-kopf]]:invisible [&_[data-antwort]]:pointer-events-none [&_[data-antwort]]:opacity-0 [&_[data-antwort-laeuft]]:opacity-0 [&_[data-story-karten]]:pointer-events-none [&_[data-story-karten]]:opacity-0 [&_[data-story-fruehere-fragen]]:opacity-0"

export function WebsiteStorySektionRahmen({
  section,
  headingCase = "capitalize",
  theme = OLDIES_THEME,
  status,
  children,
  teppich,
  abgetaucht = false,
  fragt = false,
  fest = true,
  eingabe,
  vollbild = false,
  onVollbildZu,
}: WebsiteStorySektionRahmenProps): React.ReactElement {
  const { t } = useTranslation()
  const flaeche = surfaceStyle(section.bg, theme)
  const { vor, fragen, nach } = React.useMemo(() => storyBloecke(section), [section])

  return (
    <section
      className={cn(
        "isolate px-4 sm:px-6",
        // Vollbild: dieselbe Sektion, fest ueber dem Bildschirm; sie scrollt in sich (Leseansicht).
        // Solange die Frage laeuft, gehoert jede Fingerbewegung dem Schwarm.
        vollbild ? cn("fixed inset-0 z-50 overflow-y-auto overscroll-contain pb-16", fragt && "touch-none") : "relative py-8 sm:py-14",
        // Die Graph-Ansicht liegt in dieser Sektion: sie muss ueber der Navigation der Seite stehen.
        abgetaucht && !vollbild && "z-50",
        flaeche.className,
      )}
      style={flaeche.style}
      data-website-story
      data-story-vollbild={vollbild || undefined}
    >
      {teppich && <style>{ANTWORT_EIN}</style>}
      {teppich && (
        // Graph-Ansicht: die Ebene liegt als eigene Seite ueber dem Bildschirm, deckend in der Farbe der Flaeche.
        // Haelt der Bildschirm sie nicht fest (`fest` = false), bleibt sie auf der Flaeche der Sektion —
        // hoechstens so hoch wie der Bildschirm, sonst laege die Mitte der Wolke ausser Sicht.
        <div className={abgetaucht ? cn(fest ? "fixed inset-0" : "absolute inset-x-0 top-0 h-full max-h-[100dvh]", "z-50", flaeche.className) : "absolute inset-0 z-0"} style={abgetaucht ? flaeche.style : undefined}>{teppich}</div>
      )}
      {/* Mit Teppich: Klicks gehen nur dort an die Karte, wo sie liegt; sonst an den Teppich. */}
      <div
        className={cn(
          "relative z-10 transition-opacity duration-300",
          SECTION_WIDTH,
          teppich && "pointer-events-none",
          teppich && TEPPICH_ZONE,
          teppich && (fragt ? ANTWORT_VERBORGEN : ANTWORT_SICHTBAR),
          abgetaucht && ERKUNDEN,
        )}
      >
        {section.kicker && !vollbild && <p className={KICKER_CLASS}>{section.kicker}</p>}
        <div className={cn(vollbild ? "overflow-visible" : "overflow-hidden", "text-neutral-900", teppich ? TEPPICH_KARTE : "rounded-3xl border border-black/10 bg-white shadow-lg")}>
          <div className={cn("pb-5 sm:pb-6 sm:pt-8", vollbild ? "pt-0" : "pt-6", teppich ? "px-0" : "px-4 sm:px-10")}>
            {/* Die Karte ist weiss: Markdown-Farben der Flaeche `default`, nicht der Sektions-Flaeche. */}
            {/* Status-Plakette klein ueber der Ueberschrift (Owner 24.11.2026) — keine eigene Kopfzeile mehr. */}
            {status && !vollbild && <div className="mb-3" data-story-status>{status}</div>}
            {vor.length > 0 && !vollbild && <SectionContent blocks={vor} bg="default" headingCase={headingCase} theme={theme} />}
            {/* Die Huelle um die Fragebox bleibt in der Seite wie im Vollbild DIESELBE (R5, 24.11.2026): Geht das
                Vollbild beim Tippen in die Box auf, behaelt das Feld Fokus und Tastatur. Im Vollbild ist sie der
                Kopf: bleibt beim Lesen oben stehen, deckend in der Farbe der Flaeche. */}
            <div
              className={vollbild ? cn("pointer-events-auto sticky top-0 z-20 -mx-4 mb-2 flex items-start gap-1 px-2 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]", teppich ? flaeche.className : "bg-white") : undefined}
              style={vollbild && teppich ? flaeche.style : undefined}
              data-story-vollbild-kopf={vollbild || undefined}
            >
              {vollbild && (
                <button type="button" onClick={onVollbildZu} aria-label={t("website.story.vollbildZu")} title={t("website.story.vollbildZu")} className={"flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-current"} data-story-vollbild-zu>
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              )}
              <div className={vollbild ? "min-w-0 flex-1" : undefined}>{eingabe}</div>
            </div>
            {children ?? <StoryVorschau fragen={fragen} hinweis={t("website.story.vorschauHinweis")} />}
            {nach.length > 0 && !vollbild && (
              // Legende/Vertrauenszeile: klein und dezent (Vorlage) — ueberschreibt die
              // Prose-Groesse der Absaetze, die sonst 20 px betraegt.
              <div className="mt-6 [&_p]:mb-0 [&_p]:!text-xs [&_p]:leading-relaxed [&_p]:text-neutral-500 sm:[&_p]:!text-sm">
                <SectionContent blocks={nach} bg="default" headingCase={headingCase} theme={theme} />
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
