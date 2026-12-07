"use client"

/**
 * @fileoverview Der ganze Lucide-Satz — NUR ueber `icon-by-name.tsx` nachladen.
 *
 * @description
 * Diese Datei ist der einzige Ort, der `import * as LucideIcons` haelt. Wer
 * sie fest einbindet, holt den ganzen Satz (rund 1 MB) in seinen ersten Code
 * zurueck. `IconByName` laedt sie per `React.lazy`, und nur fuer Namen, die
 * nicht in dessen fester Liste stehen.
 */

import * as React from "react"
import * as LucideIcons from "lucide-react"
import type { IconByNameProps, IconComponent } from "./icon-by-name"

// Schon gemeldete unbekannte Namen — eine Meldung je Name, nicht je Render.
const reported = new Set<string>()

/** Lucide-Symbole sind `forwardRef`-Objekte; Helfer wie `createLucideIcon` sind Funktionen und keine Symbole. */
function resolveIcon(name: string): IconComponent | null {
  const candidate = (LucideIcons as Record<string, unknown>)[name]
  if (typeof candidate !== "object" || candidate === null) return null
  if (!("$$typeof" in candidate)) return null
  return candidate as unknown as IconComponent
}

export default function FullSetIcon({ name, className, fallback: Fallback }: Required<Pick<IconByNameProps, "name" | "fallback">> & Pick<IconByNameProps, "className">): React.ReactElement {
  const Icon = resolveIcon(name)
  if (!Icon) {
    if (!reported.has(name)) {
      reported.add(name)
      console.warn(`[IconByName] Unbekannter Lucide-Name "${name}" — es steht das Ersatz-Symbol.`)
    }
    return <Fallback className={className} />
  }
  return <Icon className={className} />
}
