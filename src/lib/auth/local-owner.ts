/**
 * @fileoverview Der feste lokale Besitzer im Modus `lokal` (Welle O1)
 *
 * Ohne Anmeldung ist, wer die App oeffnet, ihr Besitzer (Plan offline-desktop,
 * Entscheid E3). Er traegt die E-Mail `lokal@knowledgescout.invalid`: Die
 * Endung `.invalid` ist reserviert (RFC 2606) und gehoert niemandem, eine Mail
 * an diese Adresse kann nie zugestellt werden.
 *
 * Die Objekte haben dieselbe Form, die der Code von Clerk liest
 * (`emailAddresses[0].emailAddress`, `primaryEmailAddress.emailAddress`,
 * Namen, `publicMetadata`). Sie sind eingefroren: Niemand soll den Besitzer
 * zur Laufzeit veraendern.
 */

import type { AuthState, AuthUser, UseAuthResult, UseUserResult } from './types'

/** E-Mail des lokalen Besitzers; Schluessel in der Datenbank wie jede andere E-Mail */
export const LOCAL_OWNER_EMAIL = 'lokal@knowledgescout.invalid'

/** Feste Kennung des lokalen Besitzers (nur fuer `userId`-Pruefungen, nie als Schluessel) */
export const LOCAL_OWNER_ID = 'lokal'

const LOCAL_OWNER_EMAIL_ID = 'lokal-email'

const localEmailAddress = Object.freeze({ id: LOCAL_OWNER_EMAIL_ID, emailAddress: LOCAL_OWNER_EMAIL })

/** Der lokale Besitzer als Nutzerobjekt fuer `currentUser()` und `useUser()` */
export const LOCAL_OWNER_USER: Readonly<AuthUser> = Object.freeze({
  id: LOCAL_OWNER_ID,
  emailAddresses: Object.freeze([localEmailAddress]) as AuthUser['emailAddresses'],
  primaryEmailAddressId: LOCAL_OWNER_EMAIL_ID,
  primaryEmailAddress: localEmailAddress,
  firstName: null,
  lastName: null,
  fullName: null,
  username: null,
  imageUrl: '',
  publicMetadata: Object.freeze({}),
})

/** Ergebnis von `auth()` / `getAuth()` im Modus `lokal` */
export const LOCAL_OWNER_AUTH: Readonly<AuthState> = Object.freeze({ userId: LOCAL_OWNER_ID })

/** Ergebnis von `useUser()` im Modus `lokal`: immer geladen und angemeldet */
export const LOCAL_OWNER_USE_USER: UseUserResult = Object.freeze({
  isLoaded: true,
  isSignedIn: true,
  user: LOCAL_OWNER_USER,
})

/** Ergebnis von `useAuth()` im Modus `lokal`: immer geladen und angemeldet */
export const LOCAL_OWNER_USE_AUTH: UseAuthResult = Object.freeze({
  isLoaded: true,
  isSignedIn: true,
  userId: LOCAL_OWNER_ID,
  getToken: async () => null,
})
