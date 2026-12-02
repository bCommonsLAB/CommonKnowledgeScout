"use client"

/**
 * Bausteine der Verarbeitungsseite rund um Vorlage ↔ Inhaltstyp
 * (Owner 02.12.2026): Inhaltstyp der Library sichtbar machen und eine
 * Unstimmigkeit mit Feld, Anzeigenamen und Auswegen erklaeren.
 */

import Link from "next/link"
import { contentTypeTitle } from "@/lib/detail-view-types/content-type-catalog"
import type { TemplateConsistencyResult } from "@/lib/templates/template-consistency"
import {
  CONTENT_TYPE_SETTINGS_HREF,
  type TemplateSaveDecision,
} from "@/lib/templates/template-save-decision"

/** Zeile „Inhaltstyp dieser Bibliothek: … — ändern unter Einstellungen → Archive". */
export function LibraryContentTypeLine({ viewType }: { viewType: string }) {
  return (
    <p className="text-sm">
      Inhaltstyp dieser Bibliothek: <strong>{contentTypeTitle(viewType)}</strong>
      {' — ändern unter '}
      <Link href={CONTENT_TYPE_SETTINGS_HREF} className="underline">
        Einstellungen → Archive
      </Link>
    </p>
  )
}

/**
 * Hinweis unter dem Feld Vorlage. Bei Unstimmigkeit zeigt er die Meldung
 * der Speicher-Entscheidung (gesperrt oder „bestand schon vorher") und den
 * Link zum Inhaltstyp; sonst die Meldung der Konsistenz-Pruefung.
 */
export function TemplateConsistencyHint({
  consistency,
  decision,
}: {
  consistency: TemplateConsistencyResult
  decision: TemplateSaveDecision
}) {
  const className =
    decision.action === 'block'
      ? 'text-sm text-destructive'
      : consistency.level === 'ok'
      ? 'text-sm text-muted-foreground'
      : 'text-sm text-amber-600 dark:text-amber-400'
  const text = consistency.level === 'error' ? decision.message : consistency.message
  return (
    <div className={`${className} space-y-1`}>
      <p>{text}</p>
      {decision.showContentTypeLink && (
        <p>
          <Link href={CONTENT_TYPE_SETTINGS_HREF} className="underline">
            Inhaltstyp ändern unter Einstellungen → Archive
          </Link>
        </p>
      )}
    </div>
  )
}
