"use client"

/**
 * @fileoverview Lucide-Symbol nach Namen — ohne den ganzen Symbolsatz zu laden.
 *
 * @description
 * Symbolnamen stehen als Text in den Daten (Library-Einstellung „Icon",
 * Erfassungs-Typen). Frueher holten die Aufrufer dafuer `import * as
 * LucideIcons` — der ganze Satz (rund 1 MB) lag damit im ersten Code der
 * Startseite (Analyse `docs/analysis/ladezeiten-und-nachladen.md`, Befund 4).
 *
 * Hier liegen die Namen, die die Anwendung selbst anbietet oder vergibt, fest
 * im Baustein. Jeder andere Name laedt den ganzen Satz EINMAL nach, als eigene
 * Datei, und nur dann. Bis er da ist, steht das Ersatz-Symbol.
 *
 * Nebenbefund derselben Analyse: Die alte Pruefung `typeof Icon === 'function'`
 * traf nie zu (Lucide liefert `forwardRef`-Objekte) — ein gewaehltes Symbol
 * wurde deshalb nie gezeigt. Dieser Baustein zeigt es.
 */

import * as React from "react"
import {
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  Code2,
  FileText,
  Globe,
  GraduationCap,
  Heart,
  Leaf,
  Library,
  Lightbulb,
  MessageSquare,
  Mic,
  Presentation,
  Star,
  Target,
  Upload,
  Users,
  Zap,
} from "lucide-react"

export type IconComponent = React.ComponentType<{ className?: string }>

/**
 * Fest eingebaute Symbole: die Auswahlliste der Library-Einstellungen
 * (`public-form.tsx`, COMMON_ICONS) und die Namen, die der Code selbst vergibt
 * (`library-creation-config.ts`, `capture-wizards.ts`).
 */
export const BUILT_IN_ICONS: Readonly<Record<string, IconComponent>> = {
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  Code2,
  FileText,
  Globe,
  GraduationCap,
  Heart,
  Leaf,
  Library,
  Lightbulb,
  MessageSquare,
  Mic,
  Presentation,
  Star,
  Target,
  Upload,
  Users,
  Zap,
}

// Der ganze Satz als eigene, nachgeladene Datei — nur fuer Namen ausserhalb der Liste oben.
const FullSetIcon = React.lazy(() => import("./icon-by-name-full-set"))

export interface IconByNameProps {
  /** Lucide-Name in der Schreibweise der Daten, z. B. `Leaf`. Fehlt er, steht das Ersatz-Symbol. */
  name?: string
  className?: string
  /** Was steht, wenn kein Name gesetzt ist, der Name unbekannt ist oder der Satz noch laedt. */
  fallback: IconComponent
}

export function IconByName({ name, className, fallback: Fallback }: IconByNameProps): React.ReactElement {
  if (!name) return <Fallback className={className} />
  const BuiltIn = BUILT_IN_ICONS[name]
  if (BuiltIn) return <BuiltIn className={className} />
  return (
    <React.Suspense fallback={<Fallback className={className} />}>
      <FullSetIcon name={name} className={className} fallback={Fallback} />
    </React.Suspense>
  )
}
