/**
 * @fileoverview Personenliste fuer die Prozessbegleitung (Vorhaben 5, BR6,
 * Owner-Entscheid 21.12.2026).
 *
 * Begleitende sehen die Mitglieder nur, um den Zusatz „begleitet das
 * Gespräch“ an aktiven Co-Creators zu setzen oder zu entfernen — mit Namen,
 * nie mit E-Mail-Adressen (Owner-Entscheid 21.12.2026). Keine
 * Einladung, keine Rollenwahl, kein Entfernen — das bleibt beim Owner bzw.
 * der Moderation. Welche Liste erscheint, entscheidet der Server
 * (`verwaltung` aus `GET /api/libraries/[id]/members`), nicht die Oberflaeche.
 */

"use client"

import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ks/ui"
import type { LibraryMember } from "@/types/library-members"
import type { BegleitMitglied } from "@/lib/library-access/begleit-mitglied"
import { ProzessbegleitungSchalter } from "@/components/settings/prozessbegleitung-schalter"

interface MembersBegleitungListeProps {
  libraryId: string
  /** Vom Server ohne E-Mail-Adressen (Owner-Entscheid 21.12.2026). */
  members: BegleitMitglied[]
  /** Nach dem Umschalten: Liste neu laden. */
  onGeaendert: () => Promise<void>
}

/** Rollen-Bezeichnung wie in der Verwaltungsliste des Owners. */
const ROLLEN_TEXT = new Map<LibraryMember["role"], string>([
  ["co-creator", "Co-Creator"],
  ["contributor", "Mitwirkender"],
  ["moderator", "Moderator"],
  ["owner", "Owner"],
])

function rollenText(role: LibraryMember["role"]): string {
  const text = ROLLEN_TEXT.get(role)
  if (!text) throw new Error(`Unbekannte Mitgliederrolle: "${String(role)}"`)
  return text
}

export function MembersBegleitungListe({ libraryId, members, onGeaendert }: MembersBegleitungListeProps) {
  if (members.length === 0) {
    return <p className="text-sm text-muted-foreground">Noch keine Mitglieder.</p>
  }
  return (
    <div className="rounded-md border overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Rolle</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {members.map((member) => (
            <TableRow key={member.kennung}>
              <TableCell className="font-medium">{member.name}</TableCell>
              <TableCell>
                <Badge variant="outline">{rollenText(member.role)}</Badge>
                <ProzessbegleitungSchalter
                  libraryId={libraryId}
                  member={{ ziel: { kennung: member.kennung }, name: member.name, role: member.role, status: member.status, prozessbegleitung: member.prozessbegleitung }}
                  onGeaendert={onGeaendert}
                />
              </TableCell>
              <TableCell>{member.status === "active" ? "Aktiv" : "Ausstehend"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
