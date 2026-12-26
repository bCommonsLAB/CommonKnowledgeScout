"use client"

import { WebsiteFreigabeForm } from "@/components/settings/website-freigabe-form"
import { useSettingsLibraryId } from "@/components/settings/hooks/use-settings-library-id"
import { Separator } from "@ks/ui"

/** „Website freigeben“ (25.12.2026): fuer Owner und Co-Creators; die Route prueft das Recht. */
export default function WebsiteFreigabePage() {
  const libraryId = useSettingsLibraryId()
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">Website freigeben</h3>
        <p className="text-sm text-muted-foreground">
          Hier entscheiden Sie, ob auch Personen ohne Zugang die Website dieses Raums sehen.
        </p>
      </div>
      <Separator />
      {libraryId ? <WebsiteFreigabeForm key={libraryId} libraryId={libraryId} /> : <p className="text-sm">Bitte wählen Sie zuerst eine Bibliothek aus.</p>}
    </div>
  )
}
