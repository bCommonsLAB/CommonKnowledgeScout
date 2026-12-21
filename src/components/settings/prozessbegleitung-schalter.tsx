/**
 * @fileoverview Schalter „begleitet das Gespräch (Prozessbegleitung)“ an
 * einem aktiven Co-Creator (Vorhaben 5, Welle BR6).
 *
 * In der Mitgliederverwaltung des Owners und in der Liste fuer die
 * Prozessbegleitung (Owner-Entscheid 21.12.2026). Der Server prueft selbst
 * (`PATCH /api/libraries/[id]/members/prozessbegleitung`: Owner oder
 * Prozessbegleitung, nur aktive Co-Creators). Erklaertext aus
 * `docs/concepts/rollen-im-dialog.md` §4.
 */

"use client"

import { useState } from "react"
import { Label, Switch, useToast } from "@ks/ui"
import type { LibraryMember } from "@/types/library-members"

interface ProzessbegleitungSchalterProps {
  libraryId: string
  member: LibraryMember
  /** Nach dem Speichern: Liste neu laden. */
  onGeaendert: () => Promise<void>
}

/** Ein Satz je Rolle, wie in der Einladung (rollen-im-dialog §4). */
export const PROZESSBEGLEITUNG_ERKLAERUNG = "Redet mit und hält zusätzlich den Rahmen: Themen, Regeln, Vorlagen."

export function ProzessbegleitungSchalter({ libraryId, member, onGeaendert }: ProzessbegleitungSchalterProps) {
  const { toast } = useToast()
  const [speichert, setSpeichert] = useState(false)
  const id = `prozessbegleitung-${member.userEmail}`

  // Nur an aktiven Co-Creators; Moderation und Mitwirkende bekommen den Zusatz nicht.
  if (member.role !== "co-creator" || member.status !== "active") return null

  async function setzen(wert: boolean) {
    setSpeichert(true)
    try {
      const response = await fetch(`/api/libraries/${encodeURIComponent(libraryId)}/members/prozessbegleitung`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: member.userEmail, prozessbegleitung: wert }),
      })
      const data = (await response.json().catch(() => ({}))) as { error?: string }
      if (!response.ok) throw new Error(data.error ?? `Fehler ${response.status}`)
      toast({
        title: wert ? "Prozessbegleitung vergeben" : "Prozessbegleitung entfernt",
        description: wert
          ? `${member.userEmail} kann jetzt Facetten, Regeln, Vorlagen und den Suchindex pflegen.`
          : `${member.userEmail} redet weiter mit, hält aber nicht mehr den Rahmen.`,
      })
      await onGeaendert()
    } catch (err) {
      toast({
        title: "Fehler",
        description: err instanceof Error ? err.message : "Unbekannter Fehler",
        variant: "destructive",
      })
    } finally {
      setSpeichert(false)
    }
  }

  return (
    <div className="flex items-start gap-2 mt-2">
      <Switch id={id} checked={member.prozessbegleitung === true} disabled={speichert} onCheckedChange={(w) => void setzen(w)} />
      <div className="space-y-0.5">
        <Label htmlFor={id} className="text-xs font-normal">begleitet das Gespräch (Prozessbegleitung)</Label>
        <p className="text-xs text-muted-foreground">{PROZESSBEGLEITUNG_ERKLAERUNG}</p>
      </div>
    </div>
  )
}
