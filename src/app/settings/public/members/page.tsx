/**
 * @fileoverview Library Members Management Page
 * 
 * @description
 * Seite fuer die Verwaltung von Library-Mitgliedern (Co-Creators und Moderatoren).
 * Owner verwalten alles. Die Prozessbegleitung (BR6, Owner-Entscheid
 * 21.12.2026) sieht nur die Liste mit dem Schalter „begleitet das Gespräch“;
 * welche Ansicht, sagt der Server (`verwaltung`).
 * 
 * @module settings
 */

"use client"

import { useEffect, useState } from "react"
import { useActiveLibraryId } from '@ks/shell/react'
import { MembersList } from "@/components/settings/members-list"
import { MembersBegleitungListe } from "@/components/settings/members-begleitung-liste"
import type { BegleitMitglied } from "@/lib/library-access/begleit-mitglied"
import { ZugriffLink } from "@/components/library/zugriff/zugriff-link"
import { ReadersList } from "@/components/settings/readers-list"
import { Alert, AlertDescription, AlertTitle, Separator } from '@ks/ui'
import { AlertCircle, Loader2 } from "lucide-react"

/**
 * Seite für Verwaltung von Library-Mitgliedern (Moderatoren)
 * 
 * Zeigt alle Moderatoren für die aktive Library an.
 * Nur für Owner zugänglich.
 */
export default function MembersPage() {
  const activeLibraryId = useActiveLibraryId()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [hasPermission, setHasPermission] = useState<boolean | null>(null)
  // Vom Server: 'voll' (Owner) oder 'nur-prozessbegleitung' (BR6); null = noch unbekannt.
  const [verwaltung, setVerwaltung] = useState<'voll' | 'nur-prozessbegleitung' | null>(null)
  const [begleitMitglieder, setBegleitMitglieder] = useState<BegleitMitglied[]>([])
  const [neuLaden, setNeuLaden] = useState(0)

  useEffect(() => {
    async function checkPermission() {
      if (!activeLibraryId) {
        setHasPermission(false)
        setLoading(false)
        return
      }

      try {
        // Prüfe Berechtigung durch Versuch, Mitglieder abzurufen
        const response = await fetch(`/api/libraries/${activeLibraryId}/members`)
        
        if (response.status === 403) {
          setHasPermission(false)
          setError('Keine Berechtigung. Nur Owner können Moderatoren verwalten.')
        } else if (!response.ok) {
          setError('Fehler beim Laden der Mitglieder')
        } else {
          const data = (await response.json()) as { members?: BegleitMitglied[]; verwaltung?: unknown }
          if (data.verwaltung !== 'voll' && data.verwaltung !== 'nur-prozessbegleitung') {
            throw new Error(`Unbekannter Verwaltungsumfang: ${String(data.verwaltung)}`)
          }
          setVerwaltung(data.verwaltung)
          setBegleitMitglieder(data.members ?? [])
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
  }, [activeLibraryId, neuLaden])

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h3 className="text-lg font-medium">Mitglieder verwalten</h3>
          <p className="text-sm text-muted-foreground">
            Verwalten Sie Co-Creators und Moderatoren fuer Ihre Library.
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
          <h3 className="text-lg font-medium">Mitglieder verwalten</h3>
          <p className="text-sm text-muted-foreground">
            Verwalten Sie Co-Creators und Moderatoren fuer Ihre Library.
          </p>
        </div>
        <Separator />
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Keine Bibliothek ausgewaehlt</AlertTitle>
          <AlertDescription>
            Bitte waehlen Sie zuerst eine Bibliothek aus, um Mitglieder zu verwalten.
          </AlertDescription>
        </Alert>
      </div>
    )
  }

  if (hasPermission === false) {
    return (
      <div className="space-y-6">
        <div>
          <h3 className="text-lg font-medium">Mitglieder verwalten</h3>
          <p className="text-sm text-muted-foreground">
            Verwalten Sie Co-Creators und Moderatoren fuer Ihre Library.
          </p>
        </div>
        <Separator />
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Keine Berechtigung</AlertTitle>
          <AlertDescription>
            {error || 'Nur Owner koennen Mitglieder verwalten.'}
          </AlertDescription>
        </Alert>
      </div>
    )
  }

  if (verwaltung === 'nur-prozessbegleitung') {
    return (
      <div className="space-y-6">
        <div>
          <h3 className="text-lg font-medium">Personen</h3>
          <p className="text-sm text-muted-foreground">
            Als Prozessbegleitung kannst du aktiven Co-Creators den Zusatz „begleitet das Gespräch“ geben
            oder wieder nehmen. Einladen kannst du in der Library oben unter „Wer ist dabei?“; Rollen ändern
            und Entfernen macht der Owner.
          </p>
          <ZugriffLink libraryId={activeLibraryId} className="mt-2" />
        </div>
        <Separator />
        <MembersBegleitungListe
          libraryId={activeLibraryId}
          members={begleitMitglieder}
          onGeaendert={async () => setNeuLaden((n) => n + 1)}
        />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">Personen & Rollen</h3>
        <p className="text-sm text-muted-foreground">
          Alle Personen mit Zugang zu Ihrer Bibliothek — mit einem Einladungs-Flow
          für alle Rollen: <strong>Leser</strong> sehen nur die Inhalte,{" "}
          <strong>Moderatoren</strong> verwalten Zugriffsanfragen,{" "}
          <strong>Co-Creators</strong> arbeiten voll mit (ohne Einstellungen).
        </p>
        <ZugriffLink libraryId={activeLibraryId} className="mt-2" />
      </div>
      <Separator />
      <MembersList libraryId={activeLibraryId} />
      <Separator />
      {/* UX-4: Leser waren bisher nirgends als Personen sichtbar */}
      <ReadersList libraryId={activeLibraryId} />
    </div>
  )
}



