/**
 * Was die Prozessbegleitung in der Personenliste von einem Mitglied sieht —
 * bewusst OHNE E-Mail-Adresse (Vorhaben 5, BR6; Owner-Entscheid 21.12.2026).
 * Eigene Datei ohne `server-only`, damit die Oberflaeche den Typ nutzen kann.
 */

import type { LibraryMember } from '@/types/library-members'

export interface BegleitMitglied {
  /** Undurchsichtige Kennung fuer den Schalter (kein Rueckschluss auf die Adresse). */
  kennung: string
  /** Anzeigename aus Clerk oder „Mitglied <n>“ — nie die E-Mail. */
  name: string
  role: LibraryMember['role']
  status: LibraryMember['status']
  prozessbegleitung?: true
}
