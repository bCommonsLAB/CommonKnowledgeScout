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

/**
 * Wen der Schalter betrifft. Der Owner nennt die E-Mail; die Begleitung kennt
 * keine Adressen und nennt die Kennung aus `GET …/members` (Owner-Entscheid
 * 21.12.2026). `name` ist nur fuer die Anzeige.
 */
export interface SchalterMitglied {
  ziel: { email: string } | { kennung: string }
  name: string
  role: LibraryMember["role"]
  status: LibraryMember["status"]
  prozessbegleitung?: boolean
}

interface ProzessbegleitungSchalterProps {
  libraryId: string
  member: SchalterMitglied
  /** Nach dem Speichern: Liste neu laden. */
  onGeaendert: () => Promise<void>
}

/** Ein Satz je Rolle, wie in der Einladung (rollen-im-dialog §4). */
export const PROZESSBEGLEITUNG_ERKLAERUNG = "Redet mit und hält zusätzlich den Rahmen: Themen, Regeln, Vorlagen."

export function ProzessbegleitungSchalter({ libraryId, member, onGeaendert }: ProzessbegleitungSchalterProps) {
  const { toast } = useToast()
  const [speichert, setSpeichert] = useState(false)
  const id = `prozessbegleitung-${"email" in member.ziel ? member.ziel.email : member.ziel.kennung}`

  // Nur an aktiven Co-Creators; Moderation und Mitwirkende bekommen den Zusatz nicht.
  if (member.role !== "co-creator" || member.status !== "active") return null

  async function setzen(wert: boolean) {
    setSpeichert(true)
    try {
      const response = await fetch(`/api/libraries/${encodeURIComponent(libraryId)}/members/prozessbegleitung`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...member.ziel, prozessbegleitung: wert }),
      })
      const data = (await response.json().catch(() => ({}))) as { error?: string }
      if (!response.ok) throw new Error(data.error ?? `Fehler ${response.status}`)
      toast({
        title: wert ? "Prozessbegleitung vergeben" : "Prozessbegleitung entfernt",
        description: wert
          ? `${member.name} kann jetzt Facetten, Regeln, Vorlagen und den Suchindex pflegen.`
          : `${member.name} redet weiter mit, hält aber nicht mehr den Rahmen.`,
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
