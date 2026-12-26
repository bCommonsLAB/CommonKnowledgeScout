/**
 * @fileoverview Library Members Types
 * 
 * @description
 * Type definitions for library member roles and permissions.
 * Handles owner and moderator roles for library access management.
 * 
 * @module library-members
 */

import type { EinladeRolle, EinladungsAngaben } from './library-einladung';

/**
 * Library member role
 * - 'owner': Voller Zugriff auf alle Library-Einstellungen und Zugriffsverwaltung
 * - 'moderator': Kann Zugriffsanfragen verwalten und Einladungen senden, kein Zugang zu Library-Einstellungen
 * - 'co-creator': Voller Arbeitszugriff (Archiv, Explore, Story, Templates), aber kein Zugang zu Settings.
 *   Arbeitet auf derselben libraryId wie der Owner (geteilte Shadow Twins, Stories, Vektor-Daten).
 * - 'contributor': Darf erfassen (Submissions anlegen) und den eigenen Preview sehen,
 *   aber NICHT publizieren, abnehmen oder Co-Creator-Arbeit leisten (ADR-0004 E2).
 *   Liegt zwischen `reader` und `co-creator`.
 */
export type LibraryRole = 'owner' | 'moderator' | 'co-creator' | 'contributor';

/** Einladungsstatus eines Mitglieds */
export type MemberStatus = 'pending' | 'active' | 'declined';

/** Angebotene neue Rolle; die bisherige gilt bis zur Annahme weiter (26.12.2026). */
export interface Rollenwechsel extends EinladungsAngaben {
  /** Kennung dieser Einladung, wird bei Annahme zu `einladungId`. */
  id: string;
  rolle: Exclude<EinladeRolle, 'reader'>;
  /** Nie an den Client. */
  inviteToken: string;
  von: string;
  am: Date;
}

/**
 * Library member document
 * Represents a user's role in a library.
 * Mitglieder durchlaufen einen Einladungsflow: pending -> active.
 */
export interface LibraryMember extends EinladungsAngaben {
  /** Library ID this member belongs to */
  libraryId: string;
  /** Email address of the member */
  userEmail: string;
  /** Role of the member */
  role: LibraryRole;
  /** Einladungsstatus: 'pending' bis zur Bestaetigung, dann 'active' */
  status: MemberStatus;
  /** Timestamp when the member was added/invited */
  addedAt: Date;
  /** Email of the user who added this member */
  addedBy: string;
  /** Einladungs-Token fuer den Bestaetigungslink; bleibt nach der Annahme, damit der Link in der Mail nicht zum Fehler wird. Nie an den Client. */
  inviteToken?: string;
  /** Kennung dieser Einladung fuer Einwand und Zurueckziehen; eine neue Einladung bekommt eine neue. */
  einladungId?: string;
  /** Offenes Angebot einer anderen Rolle; siehe `library-rollenwechsel.ts`. */
  rollenwechsel?: Rollenwechsel;
  rollenwechselAbgelehntAm?: Date;
  /** Zeitpunkt der Ablehnung durch die eingeladene Person. */
  declinedAt?: Date;
  /** Zeitpunkt der Annahme der Einladung */
  acceptedAt?: Date;
  /**
   * User-spezifischer lokaler Pfad zur geteilten Library (Variante A,
   * siehe docs/per-user-storage-path-analyse.md).
   *
   * Hintergrund: Bei `library.type === 'local'` zeigt der Owner-Pfad
   * (z.B. `C:\Users\owner\Crystal Design GmbH\DIVA Catalog-Team`) auf
   * ein Sync-Verzeichnis (SharePoint/OneDrive Sync). Co-Creator haben
   * bei sich lokal denselben Inhalt, aber unter einem anderen Pfad.
   * Dieses Feld speichert den Pfad PRO MITGLIED.
   *
   * Wird nur bei `local`-Libraries verwendet. Wird beim Annehmen der
   * Einladung gesetzt (Pflichtschritt im Invite-Flow).
   *
   * WICHTIG: Kein stiller Fallback auf den Owner-Pfad. Wenn ein
   * Co-Creator das Feld nicht hat, verweigert der Server-Provider die
   * Provider-Erstellung mit einer klaren Fehlermeldung. Siehe Rule
   * `no-silent-fallbacks.mdc`.
   */
  localPathOverride?: string;
  /**
   * Zusatz „Prozessbegleitung“ (Vorhaben 5, Welle BR6; Owner-Entscheid
   * 20.12.2026, Weg a): Diese Person redet mit UND haelt den Rahmen
   * (Stufe `einrichten`: Facetten, Regeln, Vorlagen, Index, Golden Set,
   * Nachbarn). Nie Gastgeben (Speicher, Zugaenge, Adresse, oeffentlich).
   *
   * Nur bei aktiver Rolle `co-creator` gueltig; das Setzen bei anderer Rolle
   * wird abgelehnt (`setzeProzessbegleitung`). Fehlt das Feld, begleitet die
   * Person nicht — der Bestand bleibt damit unveraendert. Eine neue Einladung
   * (`legeMitgliedEinladungAn`) entfernt den Zusatz; der Owner vergibt ihn erneut.
   */
  prozessbegleitung?: boolean;
}



