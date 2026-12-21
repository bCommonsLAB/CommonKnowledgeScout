/**
 * @fileoverview Stufe eines Werkzeugs an einer Library pruefen (Vorhaben 5, Welle BR1).
 *
 * Keine eigene Rechte-Logik: `lesen` und `mitgestalten` pruefen genau wie die
 * Fern-Route (`libraryMitRecht`, `fern-rechte.ts`); `einrichten` ueber
 * `darfEinrichten` (Owner oder Co-Creator mit Zusatz Prozessbegleitung,
 * Welle BR6); `owner` wie `requireOwner` (`LibraryService.isOwner`).
 *
 * Fehlt das Recht, sagt der Fehler im Klartext, welches Werkzeug welche Stufe
 * braucht und welche Rolle die Person in der Library hat. Bei fehlendem
 * Lesezugang bleibt es bei „nicht gefunden oder kein Zugriff“: Wer die Library
 * nicht sehen darf, erfaehrt auch nicht, dass es sie gibt.
 */
import 'server-only'
import { normalizeEmail } from '@/lib/auth/user-email'
import { libraryMitRecht } from '@/lib/geraete/fern-rechte'
import { getActiveMemberRole } from '@/lib/repositories/library-members-repo'
import { geteilterZugang } from '@/lib/repositories/library-geteilter-zugang'
import { darfEinrichten } from '@/lib/repositories/library-prozessbegleitung'
import { LibraryService } from '@/lib/services/library-service'
import type { Library } from '@/types/library'
import type { LibraryStufe } from './werkzeug-rechte'

/** Was die Stufe im Gespraech bedeutet und wer sie heute hat (fuer die Fehlermeldung). */
const STUFE_TEXT: Record<Exclude<LibraryStufe, 'lesen'>, string> = {
  mitgestalten: '„mitgestalten“ (Mitreden: Inhalte aufnehmen, ändern, veröffentlichen, entfernen) — das dürfen Owner und Co-Creators',
  einrichten: '„einrichten“ (das Gespräch begleiten: Facetten, Regeln, Vorlagen, Index) — das dürfen Owner und Prozessbegleitung',
  owner: '„owner“ (Gastgeben: Speicher, Zugänge, Adresse, Instanzdaten) — das darf nur der Owner',
}

/** Rolle der Person in der Library, in Worten (nur fuer die Fehlermeldung). */
async function rolleInWorten(userEmail: string, libraryId: string): Promise<string> {
  if (await LibraryService.getInstance().isOwner(userEmail, libraryId)) return 'Owner'
  const zugang = await geteilterZugang()
  if (!zugang.moeglich(libraryId)) return 'keine Mitgliedschaft (diese Datenhaltung kennt keine geteilten Libraries)'
  const rolle = await getActiveMemberRole(libraryId, userEmail)
  switch (rolle) {
    case null:
      return 'Leserin (genehmigte Zugriffsanfrage)'
    case 'owner':
      return 'Owner (Mitgliedschaft)'
    case 'co-creator':
      // Ohne Zusatz; mit Zusatz kaeme die Person bei `einrichten` durch und erreicht diesen Text nur bei `owner`.
      return (await zugang.begleitet(libraryId, normalizeEmail(userEmail))) ? 'Co-Creator mit Prozessbegleitung' : 'Co-Creator'
    case 'moderator':
      return 'Moderator'
    case 'contributor':
      return 'Mitwirkende'
    default: {
      const unbekannt: never = rolle
      throw new Error(`Unbekannte Rolle einer Mitgliedschaft: ${String(unbekannt)}`)
    }
  }
}

async function libraryFuerStufe(stufe: LibraryStufe, userEmail: string, libraryId: string): Promise<Library | null> {
  switch (stufe) {
    case 'lesen':
      return libraryMitRecht('library-lesen', userEmail, libraryId)
    case 'mitgestalten':
      return libraryMitRecht('library-mitgestalten', userEmail, libraryId)
    case 'einrichten': {
      const library = await libraryMitRecht('library-lesen', userEmail, libraryId)
      if (!library) return null
      return (await darfEinrichten(libraryId, userEmail)) ? library : null
    }
    case 'owner': {
      const library = await libraryMitRecht('library-lesen', userEmail, libraryId)
      if (!library) return null
      return (await LibraryService.getInstance().isOwner(userEmail, libraryId)) ? library : null
    }
    default: {
      const unbekannt: never = stufe
      throw new Error(`Unbekannte Stufe eines Werkzeugs: ${String(unbekannt)}`)
    }
  }
}

/**
 * Die Library, wenn die Person sie mit dieser Stufe erreicht; sonst ein
 * Fehler mit Klartext. `werkzeug` nennt der Fehler.
 */
export async function libraryMitStufe(stufe: LibraryStufe, userEmail: string, libraryId: string, werkzeug: string): Promise<Library> {
  const library = await libraryFuerStufe(stufe, userEmail, libraryId)
  if (library) return library
  if (stufe === 'lesen' || !(await libraryMitRecht('library-lesen', userEmail, libraryId))) {
    throw new Error(`Bibliothek nicht gefunden oder kein Zugriff: ${libraryId}`)
  }
  const rolle = await rolleInWorten(userEmail, libraryId)
  throw new Error(`${werkzeug} braucht in der Library ${libraryId} die Stufe ${STUFE_TEXT[stufe]}. Deine Rolle dort: ${rolle}.`)
}
