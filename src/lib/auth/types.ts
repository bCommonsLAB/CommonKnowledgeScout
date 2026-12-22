/**
 * @fileoverview Typen der Anmelde-Schicht (Welle O1)
 *
 * Bewusst schmal: nur die Felder, die der Code heute von Clerk liest
 * (E-Mail-Adressen, Namen, Bild, `publicMetadata`). Clerks eigene Objekte
 * (`User` auf dem Server, `UserResource` im Browser) passen strukturell
 * hinein; der feste lokale Besitzer (`./local-owner`) ebenso.
 *
 * Regel „E-Mail statt User-ID" gilt weiter: Schluessel in der Datenbank ist
 * die E-Mail (`getPreferredUserEmail` aus `./user-email`).
 */

export interface AuthEmailAddress {
  id: string
  emailAddress: string
}

/** Angemeldeter Nutzer, wie ihn `currentUser()` und `useUser()` liefern. */
export interface AuthUser {
  id: string
  emailAddresses: AuthEmailAddress[]
  primaryEmailAddressId: string | null
  primaryEmailAddress: AuthEmailAddress | null
  firstName: string | null
  lastName: string | null
  fullName: string | null
  username: string | null
  imageUrl: string
  publicMetadata: { [key: string]: unknown }
}

/** Ergebnis von `auth()` und `getAuth()` auf dem Server. */
export interface AuthState {
  userId: string | null
}

/** Ergebnis von `useUser()` im Browser (gleiche Fallunterscheidung wie Clerk). */
export type UseUserResult =
  | { isLoaded: false; isSignedIn: undefined; user: undefined }
  | { isLoaded: true; isSignedIn: false; user: null }
  | { isLoaded: true; isSignedIn: true; user: AuthUser }

/** Ergebnis von `useAuth()` im Browser (gleiche Fallunterscheidung wie Clerk). */
export type UseAuthResult = (
  | { isLoaded: false; isSignedIn: undefined; userId: undefined }
  | { isLoaded: true; isSignedIn: false; userId: null }
  | { isLoaded: true; isSignedIn: true; userId: string }
) & {
  /** Gueltiger Sitzungs-Token, bei Bedarf erneuert; `null` ohne Sitzung und im Modus `lokal`. */
  getToken: () => Promise<string | null>
}
