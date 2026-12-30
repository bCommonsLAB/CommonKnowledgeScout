"use client"

/**
 * Schalter „pflegt Felder (Feldpflege)“ an aktiven Mitwirkenden, in der
 * Mitgliederverwaltung des Owners (ADR 0011, Nachtrag 30.12.2026). Der Server
 * prüft selbst (`PATCH /api/libraries/[id]/members/feldpflege`).
 */

import { useState } from "react"
import { Label, Switch, useToast } from "@ks/ui"
import type { LibraryMember } from "@/types/library-members"

interface FeldpflegeSchalterProps {
  libraryId: string
  member: Pick<LibraryMember, "userEmail" | "role" | "status" | "feldpflege">
  /** Nach dem Speichern: Liste neu laden. */
  onGeaendert: () => Promise<void>
}

export function FeldpflegeSchalter({ libraryId, member, onGeaendert }: FeldpflegeSchalterProps) {
  const { toast } = useToast()
  const [speichert, setSpeichert] = useState(false)
  const id = `feldpflege-${member.userEmail}`
  if (member.role !== "contributor" || member.status !== "active") return null

  async function setzen(wert: boolean) {
    setSpeichert(true)
    try {
      const response = await fetch(`/api/libraries/${encodeURIComponent(libraryId)}/members/feldpflege`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: member.userEmail, feldpflege: wert }),
      })
      const data = (await response.json().catch(() => ({}))) as { error?: string }
      if (!response.ok) throw new Error(data.error ?? `Fehler ${response.status}`)
      toast({ title: wert ? "Feldpflege vergeben" : "Feldpflege entfernt" })
      await onGeaendert()
    } catch (err) {
      toast({ title: "Fehler", description: err instanceof Error ? err.message : "Unbekannter Fehler", variant: "destructive" })
    } finally {
      setSpeichert(false)
    }
  }

  return (
    <div className="mt-2 flex items-start gap-2">
      <Switch id={id} checked={member.feldpflege === true} disabled={speichert} onCheckedChange={(w) => void setzen(w)} />
      <div className="space-y-0.5">
        <Label htmlFor={id} className="text-xs font-normal">pflegt Felder (Feldpflege)</Label>
        <p className="text-xs text-muted-foreground">Ändert freigegebene Felder in der Galerie. Das Archiv bleibt zu.</p>
      </div>
    </div>
  )
}
