/**
 * @fileoverview Schnittstelle der Domaene `geraete_schluessel` (Welle O4, H1).
 *
 * Umsetzungen: `geraete-schluessel-mongo.ts` (Web-Instanz heute) und
 * `geraete-schluessel-sql.ts` (PostgreSQL/PGlite); Fassade
 * `geraete-schluessel-repo.ts`. Nur einfache Daten, nur Pruefwerte (SHA-256):
 * Schluessel und Einmal-Code im Klartext kommen hier nie an.
 */

import 'server-only'

/** Eine Anfrage, die ein Geraet nach der Anmeldung einloesen darf. */
export interface GeraeteAnfrage {
  kennung: string
  userEmail: string
  geraetName: string
  codeHash: string
  /** Pruefsumme des Pruefworts der App (PKCE, S256, base64url). */
  challenge: string
  codeGueltigBis: Date
  angelegtAm: Date
}

/** Ein verbundenes Geraet, wie die Geraete-Seite es zeigt (ohne Pruefwerte). */
export interface VerbundenesGeraet {
  kennung: string
  geraetName: string
  angelegtAm: Date
  zuletztBenutzt: Date | null
}

/** Wer hinter einem gueltigen Schluessel steht. */
export interface GeraeteInhaber {
  kennung: string
  userEmail: string
}

export interface GeraeteSchluesselSpeicher {
  /** Legt eine Anfrage an (noch ohne Schluessel). */
  anfrageAnlegen(anfrage: GeraeteAnfrage): Promise<void>
  /** Offene Anfrage zu einem Code-Pruefwert; `null` = unbekannt oder schon eingeloest. */
  anfrageFinden(codeHash: string): Promise<GeraeteAnfrage | null>
  /**
   * Loest die Anfrage ein: setzt den Schluessel-Pruefwert und leert den Code,
   * nur wenn der Code noch offen ist. `false` = schon eingeloest (einmalig).
   */
  aktivieren(kennung: string, codeHash: string, schluesselHash: string, jetzt: Date): Promise<boolean>
  /** Inhaber eines aktiven Schluessels; `null` = unbekannt oder widerrufen. */
  inhaber(schluesselHash: string): Promise<GeraeteInhaber | null>
  /** Vermerkt die letzte Benutzung. */
  benutzt(kennung: string, jetzt: Date): Promise<void>
  /** Aktive Geraete einer Person, aelteste zuerst. */
  liste(userEmail: string): Promise<VerbundenesGeraet[]>
  /** Widerruft ein Geraet der Person (Eintrag weg); `false` = nicht vorhanden. */
  entfernen(userEmail: string, kennung: string): Promise<boolean>
  /** Entfernt Anfragen, deren Code abgelaufen ist und die nie eingeloest wurden. */
  abgelaufeneEntfernen(jetzt: Date): Promise<number>
}
