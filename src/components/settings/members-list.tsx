/**
 * @fileoverview Members List Component
 * 
 * @description
 * Component for displaying and managing library members (co-creators, moderators).
 * Allows owners to remove members. Zeigt den Einladungsstatus
 * (ausstehend/aktiv) samt Einwaenden und ermoeglicht erneutes Senden.
 * Eingeladen wird im gemeinsamen Dialog (`components/einladung`).
 * 
 * Alle API-Aktionen und State-Verwaltung sind in useMembersActions extrahiert.
 * 
 * @module settings
 */

"use client"

import {
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Badge,
  Alert,
  AlertDescription,
} from '@ks/ui'
import { ConfirmActionDialog } from "@/components/shared/confirm-action-dialog"
import { Loader2, Trash2, Shield, Users, Mail, Clock, CheckCircle2 } from "lucide-react"
import { EinladenKnopf } from "@/components/einladung/einladen-knopf"
import { OrdnerHinweis } from "@/components/library/zugriff/ordner-hinweis"
import { EinwaendeHinweis } from "@/components/einladung/einwaende-hinweis"
import { useMembersActions } from "@/components/settings/hooks/use-members-actions"
import { FeldpflegeSchalter } from "@/components/settings/feldpflege-schalter"
import { ProzessbegleitungSchalter } from "@/components/settings/prozessbegleitung-schalter"

const ROLLEN_NAMEN = { 'co-creator': 'Co-Creator', contributor: 'Mitwirkender', moderator: 'Moderator' } as const

interface MembersListProps {
  libraryId: string
}

/**
 * Komponente fuer Liste der Library-Mitglieder mit Einladungsflow.
 * Delegiert API-Logik an useMembersActions.
 */
export function MembersList({ libraryId }: MembersListProps) {
  const {
    members,
    loading,
    error,
    loadMembers,
    resendingEmail,
    handleResendInvite,
    removingEmail,
    handleRemoveMember,
  } = useMembersActions({ libraryId })

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    )
  }

  return (
    <div className="space-y-4">
      {/* Invite Member Button */}
      <div className="flex justify-end">
        <EinladenKnopf libraryId={libraryId} onGesendet={() => void loadMembers()} />
      </div>

      {/* Members Table */}
      {members.length === 0 ? (
        <Alert>
          <AlertDescription>
            Keine Mitglieder vorhanden. Laden Sie Co-Creators oder Moderatoren ein.
          </AlertDescription>
        </Alert>
      ) : (
        <div className="rounded-md border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>E-Mail</TableHead>
                <TableHead>Rolle</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Eingeladen am</TableHead>
                <TableHead className="text-right">Aktionen</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((member) => (
                <TableRow key={`${member.libraryId}-${member.userEmail}`}>
                  <TableCell className="font-medium">
                    {member.userEmail}
                    <EinwaendeHinweis einwaende={member.einwaende} />
                  </TableCell>
                  <TableCell>
                    {member.role === 'co-creator' ? (
                      <Badge variant="default" className="bg-blue-600">
                        <Users className="h-3 w-3 mr-1" />
                        Co-Creator
                      </Badge>
                    ) : member.role === 'contributor' ? (
                      <Badge variant="default" className="bg-teal-600">
                        <Users className="h-3 w-3 mr-1" />
                        Mitwirkender
                      </Badge>
                    ) : (
                      <Badge variant="outline">
                        <Shield className="h-3 w-3 mr-1" />
                        Moderator
                      </Badge>
                    )}
                    {member.rollenwechsel ? (
                      <div className="mt-1 text-xs text-muted-foreground">
                        Neue Rolle angeboten: {ROLLEN_NAMEN[member.rollenwechsel.rolle]}. Bis zur Annahme gilt die bisherige.
                      </div>
                    ) : null}
                    {/* BR6: Zusatz an aktiven Co-Creators (Verwaltungsliste des Owners). */}
                    <ProzessbegleitungSchalter
                      libraryId={libraryId}
                      member={{ ziel: { email: member.userEmail }, name: member.userEmail, role: member.role, status: member.status, prozessbegleitung: member.prozessbegleitung }}
                      onGeaendert={loadMembers}
                    />
                    <FeldpflegeSchalter libraryId={libraryId} member={member} onGeaendert={loadMembers} />
                  </TableCell>
                  <TableCell>
                    {member.status === 'active' ? (
                      <Badge variant="default" className="bg-green-600">
                        <CheckCircle2 className="h-3 w-3 mr-1" />
                        Aktiv
                      </Badge>
                    ) : member.status === 'declined' ? (
                      <Badge variant="outline">Abgelehnt</Badge>
                    ) : (
                      <Badge variant="secondary">
                        <Clock className="h-3 w-3 mr-1" />
                        Ausstehend
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    {new Date(member.addedAt).toLocaleDateString('de-DE', {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                    })}
                  </TableCell>
                  <TableCell className="text-right space-x-2">
                    {/* Erneut senden - nur solange eine Antwort aussteht */}
                    {(member.status === 'pending' || member.rollenwechsel) && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleResendInvite(member.userEmail)}
                        disabled={resendingEmail === member.userEmail}
                      >
                        {resendingEmail === member.userEmail ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <>
                            <Mail className="h-4 w-4 mr-1" />
                            Erneut senden
                          </>
                        )}
                      </Button>
                    )}
                    <ConfirmActionDialog
                      title={member.status === 'pending'
                        ? `Einladung für ${member.userEmail} zurückziehen?`
                        : `Mitglied ${member.userEmail} entfernen?`}
                      description={<>{member.status === 'pending'
                        ? 'Der Einladungslink wird ungültig; Sie können die Person später erneut einladen.'
                        : 'Die Person hat ab sofort keinen Zugang mehr, auch nicht als Gast. Sie kann neu eingeladen werden oder selbst anfragen.'}
                        <OrdnerHinweis name={member.eingeladenAls ?? member.userEmail} speicher={member.oeffnetOrdner} /></>}
                      confirmLabel={member.status === 'pending' ? 'Zurückziehen' : 'Entfernen'}
                      destructive
                      onConfirm={() => void handleRemoveMember(member.userEmail, member.status)}
                      trigger={
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={removingEmail === member.userEmail}
                        >
                          {removingEmail === member.userEmail ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <>
                              <Trash2 className="h-4 w-4 mr-1" />
                              {member.status === 'pending' ? 'Zurueckziehen' : 'Entfernen'}
                            </>
                          )}
                        </Button>
                      }
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}
