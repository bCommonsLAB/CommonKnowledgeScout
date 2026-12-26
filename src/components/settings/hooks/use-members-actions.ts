/**
 * @fileoverview Hook für MembersList-Aktionen
 *
 * @description
 * Extrahiert alle API-Aktionen und State-Verwaltung aus members-list.tsx.
 * Der Hook kapselt:
 * - Mitglieder laden (loadMembers)
 * - Einladung erneut senden (handleResendInvite)
 * - Mitglied entfernen (handleRemoveMember)
 *
 * @module settings/hooks
 */

import { useState, useCallback, useEffect } from 'react'
import { useToast } from '@ks/ui'
import type { ZugriffSpeicher } from '@/lib/storage/types'
import type { LibraryMember } from '@/types/library-members'

/** `oeffnetOrdner`: kann den Ordner laut letztem Stand auch direkt oeffnen. */
export type MitgliedZeile = LibraryMember & { oeffnetOrdner?: ZugriffSpeicher }

interface UseMembersActionsOptions {
  libraryId: string
}

interface UseMembersActionsReturn {
  /** Geladene Mitglieder-Liste */
  members: MitgliedZeile[]
  /** Lade-Zustand (initial und bei Reload) */
  loading: boolean
  /** Fehler beim Laden, oder null */
  error: string | null
  /** Lädt die Mitglieder-Liste neu */
  loadMembers: () => Promise<void>

  /** E-Mail der Person, fuer die gerade Resend laeuft (oder null) */
  resendingEmail: string | null
  /** Sendet Einladungs-E-Mail erneut */
  handleResendInvite: (email: string) => Promise<void>

  /** E-Mail der Person, die gerade entfernt wird (oder null) */
  removingEmail: string | null
  /** Entfernt Mitglied oder zieht Einladung zurueck */
  handleRemoveMember: (email: string, memberStatus?: string) => Promise<void>
}

/**
 * Hook fuer alle Aktionen der MembersList-Komponente.
 * Laed initial die Mitglieder und stellt alle CRUD-Aktionen bereit.
 */
export function useMembersActions({
  libraryId,
}: UseMembersActionsOptions): UseMembersActionsReturn {
  const { toast } = useToast()
  const [members, setMembers] = useState<MitgliedZeile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // --- Lade-State ---
  const [removingEmail, setRemovingEmail] = useState<string | null>(null)
  const [resendingEmail, setResendingEmail] = useState<string | null>(null)

  /** Laedt die aktuelle Mitglieder-Liste vom API */
  const loadMembers = useCallback(async () => {
    setLoading(true)
    setError(null)

    try {
      const response = await fetch(`/api/libraries/${libraryId}/members`)

      if (!response.ok) {
        throw new Error('Fehler beim Laden der Mitglieder')
      }

      const data = await response.json()
      setMembers(data.members ?? [])
    } catch (err) {
      console.error('[useMembersActions] Mitglieder konnten nicht geladen werden:', err)
      setError(err instanceof Error ? err.message : 'Unbekannter Fehler')
    } finally {
      setLoading(false)
    }
  }, [libraryId])

  // Initial-Load
  useEffect(() => {
    loadMembers()
  }, [loadMembers])

  /** Sendet Einladungs-E-Mail erneut (nur fuer pending-Mitglieder) */
  async function handleResendInvite(email: string) {
    setResendingEmail(email)

    try {
      const response = await fetch(`/api/libraries/${libraryId}/members`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error ?? 'Fehler beim erneuten Senden')
      }

      toast({
        title: 'Einladung erneut gesendet',
        description: data.message,
      })

      await loadMembers()
    } catch (err) {
      console.error('[useMembersActions] Fehler beim erneuten Senden der Einladung:', err)
      toast({
        title: 'Fehler',
        description: err instanceof Error ? err.message : 'Unbekannter Fehler',
        variant: 'destructive',
      })
    } finally {
      setResendingEmail(null)
    }
  }

  /**
   * Entfernt Mitglied oder zieht ausstehende Einladung zurueck.
   * Die Bestaetigung uebernimmt der ConfirmActionDialog in der Liste
   * (Welle 3-IV-UX-3d) — hier wird direkt ausgefuehrt.
   */
  async function handleRemoveMember(email: string, memberStatus?: string) {
    void memberStatus
    setRemovingEmail(email)

    try {
      const url = `/api/libraries/${libraryId}/members?email=${encodeURIComponent(email)}`
      const response = await fetch(url, { method: 'DELETE' })
      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error ?? 'Fehler beim Entfernen des Mitglieds')
      }

      toast({
        title: 'Erfolg',
        description:
          memberStatus === 'pending'
            ? `Einladung fuer ${email} wurde zurueckgezogen.`
            : `Mitglied ${email} wurde entfernt.`,
      })

      await loadMembers()
    } catch (err) {
      console.error('[useMembersActions] Fehler beim Entfernen des Mitglieds:', err)
      toast({
        title: 'Fehler',
        description: err instanceof Error ? err.message : 'Unbekannter Fehler',
        variant: 'destructive',
      })
    } finally {
      setRemovingEmail(null)
    }
  }

  return {
    members,
    loading,
    error,
    loadMembers,
    resendingEmail,
    handleResendInvite,
    removingEmail,
    handleRemoveMember,
  }
}
