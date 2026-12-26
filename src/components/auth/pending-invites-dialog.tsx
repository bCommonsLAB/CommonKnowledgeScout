"use client"

/**
 * @fileoverview Dialog für ausstehende Einladungen
 *
 * Zeigt beim App-Start einen Dialog, wenn der Benutzer ausstehende
 * Einladungen (Co-Creator, Moderator, Reader) hat.
 * Der Benutzer kann jede Einladung einzeln annehmen oder ablehnen.
 * Beim Schließen wird die Library-Liste automatisch aktualisiert
 * und die zuletzt akzeptierte Library ausgewählt.
 */

import { useState, useRef } from 'react'
import { useTranslation } from '@ks/i18n/react'
import { rufe } from '@/components/einladung/anfrage'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  Button,
} from '@ks/ui'
import { Check, X, Loader2, UserPlus } from 'lucide-react'
import type { PendingInvite } from '@/app/api/user/accept-pending-invites/route'

interface PendingInvitesDialogProps {
  invites: PendingInvite[]
  /** Wird beim Schließen aufgerufen – mit der ID der zuletzt akzeptierten Library */
  onComplete: (lastAcceptedLibraryId?: string) => void
}

/** Als Gast UND Co-Creator eingeladen: zwei Zeilen, darum nicht nur die Library. */
const schluessel = (i: PendingInvite): string => `${i.type}:${i.libraryId}`

function roleLabel(role: string): string {
  switch (role) {
    case 'co-creator': return 'Co-Creator'
    case 'contributor': return 'Mitwirkender'
    case 'moderator': return 'Moderator'
    case 'reader': return 'Leser'
    default: return role
  }
}

export function PendingInvitesDialog({ invites, onComplete }: PendingInvitesDialogProps) {
  const [open, setOpen] = useState(true)
  const [states, setStates] = useState<Record<string, string>>(
    () => Object.fromEntries(invites.map(i => [schluessel(i), 'pending']))
  )
  // Was der Server gesagt hat, warum es nicht ging
  const [gruende, setGruende] = useState<Record<string, string>>({})
  const { t } = useTranslation()
  // Merkt sich die ID der zuletzt akzeptierten Library
  const lastAcceptedRef = useRef<string | undefined>(undefined)

  const allProcessed = invites.every(i => {
    const s = states[schluessel(i)]
    return s === 'accepted' || s === 'declined'
  })

  async function handleAction(invite: PendingInvite, action: 'accept' | 'decline') {
    const key = schluessel(invite)
    setStates(prev => ({ ...prev, [key]: action === 'accept' ? 'accepting' : 'declining' }))

    try {
      await rufe('/api/user/accept-pending-invites', 'POST', { libraryId: invite.libraryId, type: invite.type, action })

      if (action === 'accept') {
        lastAcceptedRef.current = invite.libraryId
      }

      setStates(prev => ({ ...prev, [key]: action === 'accept' ? 'accepted' : 'declined' }))
    } catch (error) {
      console.error('[PendingInvitesDialog] Einladung nicht beantwortet:', error)
      setGruende(prev => ({ ...prev, [key]: error instanceof Error ? error.message : String(error) }))
      setStates(prev => ({ ...prev, [key]: 'error' }))
    }
  }

  function handleClose() {
    setOpen(false)
    onComplete(lastAcceptedRef.current)
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) handleClose() }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="h-5 w-5" />
            {invites.length === 1 ? 'Einladung erhalten' : `${invites.length} Einladungen erhalten`}
          </DialogTitle>
          <DialogDescription>
            Du wurdest zu {invites.length === 1 ? 'einem Archiv' : 'folgenden Archiven'} eingeladen.
            Möchtest du die Einladung{invites.length > 1 ? 'en' : ''} annehmen?
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          {invites.map(invite => {
            const state = states[schluessel(invite)]
            const isProcessing = state === 'accepting' || state === 'declining'
            const isDone = state === 'accepted' || state === 'declined'

            return (
              <div
                key={schluessel(invite)}
                className={`flex items-center justify-between rounded-lg border p-3 transition-opacity ${
                  isDone ? 'opacity-60' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium truncate">{invite.libraryLabel}</p>
                  <p className="text-sm text-muted-foreground">
                    als {roleLabel(invite.role)} · von {invite.invitedBy ?? t('einladung.ohneNamen')}
                  </p>
                  {invite.nachricht && <p className="mt-1 whitespace-pre-wrap break-words text-sm">„{invite.nachricht}“</p>}
                  {state === 'error' && <p role="alert" className="mt-1 text-sm text-destructive">{gruende[schluessel(invite)]}</p>}
                </div>

                <div className="flex gap-2 ml-3 shrink-0">
                  {state === 'accepted' && (
                    <span className="text-sm text-green-600 font-medium flex items-center gap-1">
                      <Check className="h-4 w-4" /> Angenommen
                    </span>
                  )}
                  {state === 'declined' && (
                    <span className="text-sm text-muted-foreground flex items-center gap-1">
                      <X className="h-4 w-4" /> Abgelehnt
                    </span>
                  )}
                  {(state === 'pending' || state === 'error') && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleAction(invite, 'decline')}
                      >
                        Ablehnen
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => handleAction(invite, 'accept')}
                      >
                        Annehmen
                      </Button>
                    </>
                  )}
                  {isProcessing && (
                    <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  )}
                </div>
              </div>
            )
          })}
        </div>

        <DialogFooter>
          <Button
            variant={allProcessed ? 'default' : 'outline'}
            onClick={handleClose}
          >
            {allProcessed ? 'Schließen' : 'Später entscheiden'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
