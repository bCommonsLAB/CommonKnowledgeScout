/**
 * @fileoverview User Role Hook
 * 
 * @description
 * Hook to check if the current user is a Creator (MiSpace) or Guest (WeSpace).
 * Uses Clerk Public Metadata and checks if user is owner of any library.
 * 
 * @module hooks
 */

"use client"

import { useAuthCapabilities, useUser } from "@/lib/auth/client"
import { useLibraries } from '@ks/shell/react'
import { useAtomValue } from 'jotai'
import { mitgliedschaftenAtom } from '@/atoms/mitgliedschaften-atom'

export type UserRole = 'creator' | 'guest'

/** Eingaben der Rollen-Entscheidung (rein, testbar). */
export interface RollenEingaben {
  /** Zahl der Libraries, die der Server fuer die Person meldet; `null` = noch nicht geladen. */
  mitgliedschaften: number | null
  libraries: ReadonlyArray<{ nurAngezeigt?: boolean }>
  multipleUsers: boolean
}

/**
 * 14.12.2026: Was die Galerie nur zur Anzeige geladen hat (Explore-Seite,
 * Library-Domaene), zaehlt nicht — sonst galt jeder angemeldete Besucher dort
 * als Creator. Massgeblich ist die Liste des Servers; frisch angelegte
 * Libraries stehen schon im Atom, bevor die Liste neu geladen ist.
 * Ohne mehrere Nutzer (Desktop, Welle O3) ist, wer die App oeffnet, ihr
 * Besitzer (Entscheid E3).
 */
export function rolleAus({ mitgliedschaften, libraries, multipleUsers }: RollenEingaben): UserRole {
  const istMitglied = (mitgliedschaften ?? 0) > 0 || libraries.some((lib) => lib.nurAngezeigt !== true)
  return istMitglied || !multipleUsers ? 'creator' : 'guest'
}

/**
 * Hook to get the current user's role
 * 
 * Automatically detects Creator role if user is owner of at least one library.
 * Clerk wird nur als Identity Service Provider (ISP) verwendet.
 * Rollen werden über Library-Ownership verwaltet, nicht über Clerk Metadata.
 * 
 * @returns Object with:
 * - role: 'creator' | 'guest' | null (null if not loaded or not signed in)
 * - isCreator: boolean - true if user is a creator (owner of at least one library)
 * - isGuest: boolean - true if user is a guest
 * - isLoaded: boolean - true if Clerk has finished loading
 */
export function useUserRole() {
  const { user, isLoaded } = useUser()
  const libraries = useLibraries()
  const mitgliedschaften = useAtomValue(mitgliedschaftenAtom)
  const { multipleUsers } = useAuthCapabilities()

  if (!isLoaded || !user) {
    return {
      role: null as UserRole | null,
      isCreator: false,
      isGuest: false,
      isLoaded: false,
    }
  }

  // Wenn Benutzer Owner einer Library ist, ist er automatisch Creator
  // Rollen werden über Library-Ownership verwaltet, nicht über Clerk Metadata
  // Wenn keine Libraries geladen sind, wird der Benutzer als Guest behandelt
  // (bis die Libraries geladen sind)
  // Ohne mehrere Nutzer (Desktop, Welle O3) ist, wer die App oeffnet, ihr
  // Besitzer (Entscheid E3) und legt auch die erste Library selbst an.
  const role = rolleAus({ mitgliedschaften, libraries, multipleUsers })

  return {
    role,
    isCreator: role === 'creator',
    isGuest: role === 'guest',
    isLoaded: true,
  }
}

