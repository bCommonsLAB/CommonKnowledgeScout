"use client"

import { useEffect, useState } from "react"
import { useSettingsLibraryId } from "@/components/settings/hooks/use-settings-library-id"
import { AccessRequestsList } from "@/components/settings/access-requests-list"
import { Alert, AlertDescription, AlertTitle, Separator } from '@ks/ui'
import { AlertCircle, Loader2 } from "lucide-react"

/**
 * Seite für Verwaltung von Zugriffsanfragen
 * 
 * Zeigt alle Zugriffsanfragen für die aktive Library an.
 * Für Owner, Moderation und Co-Creators (25.12.2026); Einladen
 * dürfen alle drei (26.12.2026), welche Rollen, sagt der Server.
 */
export default function AccessRequestsPage() {
  const activeLibraryId = useSettingsLibraryId()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [hasPermission, setHasPermission] = useState<boolean | null>(null)

  useEffect(() => {
    async function checkPermission() {
      if (!activeLibraryId) {
        setHasPermission(false)
        setLoading(false)
        return
      }

      try {
        // Prüfe Berechtigung durch Versuch, Anfragen abzurufen
        const response = await fetch(`/api/libraries/${activeLibraryId}/access-requests`)
        
        if (response.status === 403) {
          setHasPermission(false)
          setError('Keine Berechtigung. Nur Owner, Moderation und Co-Creators können Zugriffsanfragen verwalten.')
        } else if (!response.ok) {
          setError('Fehler beim Laden der Zugriffsanfragen')
        } else {
          setHasPermission(true)
        }
      } catch (err) {
        console.error('Fehler beim Prüfen der Berechtigung:', err)
        setError('Fehler beim Prüfen der Berechtigung')
      } finally {
        setLoading(false)
      }
    }

    checkPermission()
  }, [activeLibraryId])

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h3 className="text-lg font-medium">Zugriffsanfragen verwalten</h3>
          <p className="text-sm text-muted-foreground">
            Verwalten Sie Zugriffsanfragen für Ihre Library.
          </p>
        </div>
        <Separator />
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </div>
    )
  }

  if (!activeLibraryId) {
    return (
      <div className="space-y-6">
        <div>
          <h3 className="text-lg font-medium">Zugriffsanfragen verwalten</h3>
          <p className="text-sm text-muted-foreground">
            Verwalten Sie Zugriffsanfragen für Ihre Library.
          </p>
        </div>
        <Separator />
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Keine Bibliothek ausgewählt</AlertTitle>
          <AlertDescription>
            Bitte wählen Sie zuerst eine Bibliothek aus, um Zugriffsanfragen zu verwalten.
          </AlertDescription>
        </Alert>
      </div>
    )
  }

  if (hasPermission === false) {
    return (
      <div className="space-y-6">
        <div>
          <h3 className="text-lg font-medium">Zugriffsanfragen verwalten</h3>
          <p className="text-sm text-muted-foreground">
            Verwalten Sie Zugriffsanfragen für Ihre Library.
          </p>
        </div>
        <Separator />
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Keine Berechtigung</AlertTitle>
          <AlertDescription>
            {error || 'Nur Owner, Moderation und Co-Creators können Zugriffsanfragen verwalten.'}
          </AlertDescription>
        </Alert>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">Zugriffsanfragen verwalten</h3>
        <p className="text-sm text-muted-foreground">
          Verwalten Sie Zugriffsanfragen für Ihre Library. Wer zugelassen wird, kann lesen, mehr nicht. Der Owner erfährt, wer entschieden hat.
        </p>
      </div>
      <Separator />
      <AccessRequestsList libraryId={activeLibraryId} />
    </div>
  )
}



