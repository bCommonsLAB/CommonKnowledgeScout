"use client"

/**
 * Sicht der Fremden auf die Website in der App (BR8, Tuerschild 25.12.2026):
 * - `nurSeiten`: Wir-Raum ohne Teilnahme — kein Weg in Galerie oder Story.
 * - `tuerschildKnopf`: „Zugang anfragen“ auf dem Tuerschild. Anonym oeffnet er
 *   die Anmeldung und kommt auf die Seite zurueck; angemeldet stellt er die
 *   Anfrage. Er sitzt nur auf Tuerschildern, und die liefert der Server nur an
 *   Personen ohne Lesezugang.
 * - `?ansicht=fremde`: Vorschau fuer alle, die an der Seite bauen. Der Server
 *   antwortet dabei wie einer Person ohne Zugang.
 */

import * as React from "react"
import { parseAsStringLiteral, useQueryState } from "nuqs"
import { SignInButton, useUser } from "@/lib/auth/client"
import { Button } from "@ks/ui"
import { useTranslation } from "@ks/i18n/react"
import { ZugriffAnfragenKnopf } from "./zugriff-anfragen-knopf"

export interface FremdeSicht {
  nurSeiten: boolean
  ansichtFremde: boolean
  tuerschildKnopf: React.ReactNode
  /** Streifen ueber der Vorschau mit dem Weg zurueck; sonst `null`. */
  hinweis: React.ReactNode
}

function TuerschildKnopf({ libraryId }: { libraryId: string }) {
  const { t } = useTranslation()
  const { isSignedIn } = useUser()
  if (isSignedIn === true) return <ZugriffAnfragenKnopf libraryId={libraryId} />
  // Zurueck auf genau diese Seite, samt `?site=`
  const rueckkehr = typeof window === "undefined" ? undefined : `${window.location.pathname}${window.location.search}`
  return (
    <SignInButton mode="modal" fallbackRedirectUrl={rueckkehr}>
      <Button size="sm">{t("explore.zugriffAnfragen")}</Button>
    </SignInButton>
  )
}

export function useFremdeSicht(args: { nurWebsite: boolean; isPublic: boolean; libraryId: string }): FremdeSicht {
  const { nurWebsite, isPublic, libraryId } = args
  const { t } = useTranslation()
  const [ansicht, setAnsicht] = useQueryState("ansicht", parseAsStringLiteral(["fremde"] as const))
  const vorschau = ansicht === "fremde"
  return {
    nurSeiten: nurWebsite || (vorschau && !isPublic),
    ansichtFremde: vorschau,
    // In der Vorschau nur zum Ansehen: Wer sie oeffnet, hat den Zugang schon.
    tuerschildKnopf: vorschau
      ? <Button size="sm" disabled>{t("explore.zugriffAnfragen")}</Button>
      : <TuerschildKnopf libraryId={libraryId} />,
    hinweis: vorschau ? (
      <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-100 px-4 py-2 text-sm text-amber-950" role="status">
        <span>{t("explore.ansichtFremde")}</span>
        <Button size="sm" variant="outline" onClick={() => void setAnsicht(null)}>{t("explore.ansichtFremdeZurueck")}</Button>
      </div>
    ) : null,
  }
}
