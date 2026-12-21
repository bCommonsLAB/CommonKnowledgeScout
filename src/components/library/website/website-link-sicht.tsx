"use client"

/**
 * Link-Sicht eines Wir-Raums in der App (Welle BR8): was die Website-Huelle
 * braucht, wenn die Library ueber den Link geladen wurde (`nurWebsite`).
 *
 * Das Paket zeigt dann nur die Seiten (`WebsiteLanding` mit `nurSeiten`); die
 * App reicht den Anmelde-Knopf fuer den Hinweis an Fragen- und Themen-Sektion
 * herein. Angemeldet ohne Teilnahme: kein Knopf (Anmelden hilft nicht).
 * Nach der Anmeldung laedt der Explorer neu und zeigt Teilnehmenden alles.
 */

import * as React from "react"
import { SignInButton, useUser } from "@/lib/auth/client"
import { Button } from "@ks/ui"
import { useTranslation } from "@ks/i18n/react"

export function useLinkSichtSeiten(
  nurWebsite: boolean,
  rueckkehr: string | null,
): { anmelden?: React.ReactNode } | undefined {
  const { t } = useTranslation()
  const { isSignedIn } = useUser()
  return React.useMemo(() => {
    if (!nurWebsite) return undefined
    if (isSignedIn === true) return {}
    return {
      anmelden: (
        <SignInButton mode="modal" fallbackRedirectUrl={rueckkehr ?? undefined}>
          <Button size="sm">{t("explore.anmelden")}</Button>
        </SignInButton>
      ),
    }
  }, [nurWebsite, isSignedIn, rueckkehr, t])
}
