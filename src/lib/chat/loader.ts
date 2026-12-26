/**
 * @fileoverview Chat Loader - Library Chat Context Loading
 * 
 * @description
 * Loads library chat context including library configuration, vector index name, and
 * normalized chat configuration. Handles both authenticated users and anonymous users
 * (for public libraries). Supports loading by library ID or slug name.
 * 
 * @module chat
 * 
 * @exports
 * - loadLibraryChatContext: Main function to load library chat context
 * - LibraryChatContext: Interface for library chat context
 * 
 * @usedIn
 * - src/app/api/chat/[libraryId]/stream/route.ts: Chat endpoint loads context
 * - src/lib/chat/orchestrator.ts: Orchestrator uses context
 * - src/lib/chat/retrievers: Retrievers use context for configuration
 * 
 * @dependencies
 * - @/lib/services/library-service: Library service for loading libraries
 * - @/lib/chat/library-migration: Migration der Chat-Konfiguration (nur im Owner-Konto)
 * - @/lib/chat/config: Chat configuration normalization
 * - @/types/library: Library type definitions
 */

import { Library } from '@/types/library'
import { LibraryService } from '@/lib/services/library-service'
import { normalizeChatConfig } from '@/lib/chat/config'
import { canReadLibrary } from '@/lib/repositories/library-members-repo'
import { besucherDarfLesen } from '@/lib/besucher-passwort/besucher-zugang'
import { migrateLibraryConfig, needsLibraryMigration } from '@/lib/chat/library-migration'

export interface LibraryChatContext {
  library: Library
  chat: ReturnType<typeof normalizeChatConfig>
}

/**
 * Cache für LibraryChatContext
 * Verhindert wiederholte MongoDB-Queries und Berechnungen
 */
interface CacheEntry {
  context: LibraryChatContext
  timestamp: number
  /** Als Besucher geladen (kein Lesezugang): Das Besucher-Passwort wird bei JEDEM Treffer neu geprueft. */
  alsBesucher: boolean
}

const contextCache = new Map<string, CacheEntry>()
const CACHE_TTL_MS = 5 * 60 * 1000 // 5 Minuten

/**
 * Generiert einen Cache-Key für LibraryChatContext
 */
function getCacheKey(userEmail: string, libraryId: string): string {
  return `${userEmail || 'anonymous'}:${libraryId}`
}

/**
 * Prüft, ob ein Cache-Eintrag noch gültig ist
 */
async function getCachedContext(userEmail: string, libraryId: string): Promise<LibraryChatContext | null> {
  const key = getCacheKey(userEmail, libraryId)
  const entry = contextCache.get(key)
  
  if (!entry) {
    return null
  }
  
  const now = Date.now()
  if (now - entry.timestamp > CACHE_TTL_MS) {
    contextCache.delete(key)
    return null
  }
  
  // Der Cache kennt die Anfrage nicht: Ein Besucher mit Zugang darf ihn nicht fuer alle oeffnen.
  if (entry.alsBesucher && !(await besucherDarfLesen(entry.context.library))) return null
  return entry.context
}

/**
 * Speichert einen LibraryChatContext im Cache
 */
function setCachedContext(userEmail: string, libraryId: string, context: LibraryChatContext, alsBesucher = false): void {
  const key = getCacheKey(userEmail, libraryId)
  contextCache.set(key, {
    context,
    timestamp: Date.now(),
    alsBesucher,
  })
}

/**
 * Löscht einen Cache-Eintrag (z.B. nach Library-Update)
 */
export function invalidateLibraryContextCache(libraryId: string): void {
  // Lösche alle Cache-Einträge für diese Library-ID
  const keysToDelete: string[] = []
  for (const [key, entry] of contextCache) {
    // Der Schluessel traegt die Kennung der Adresse; das kann auch der Slug sein.
    if (key.endsWith(`:${libraryId}`) || entry.context.library.id === libraryId) {
      keysToDelete.push(key)
    }
  }
  keysToDelete.forEach(key => contextCache.delete(key))
}

/**
 * Erstellt einen LibraryChatContext aus einer Library.
 * Behandelt Migration und Config-Normalisierung. Die Migration speichert nur
 * im Konto des Owners, nie unter der E-Mail der besuchenden Person.
 * @param library Die Library
 * @returns LibraryChatContext
 */
async function createLibraryChatContext(library: Library): Promise<LibraryChatContext> {
  if (needsLibraryMigration(library)) {
    library = await migrateLibraryConfig(library)
  }

  const chat = normalizeChatConfig(library.config?.chat)
  
  return { library, chat }
}

/**
 * Lädt eine Bibliothek für einen Benutzer (per E-Mail) und liefert
 * die normalisierte Chat-Konfiguration sowie den abgeleiteten Indexnamen.
 * Verwendet Caching, um wiederholte MongoDB-Queries zu vermeiden.
 * Führt automatische Migration durch, wenn collectionName oder indexName fehlen.
 */
export async function loadLibraryChatContext(
  userEmail: string,
  libraryId: string
): Promise<LibraryChatContext | null> {
  // Prüfe Cache zuerst
  const cached = await getCachedContext(userEmail, libraryId)
  if (cached) {
    return cached
  }
  
  const libService = LibraryService.getInstance()
  
  // Wenn keine Email vorhanden ist, versuche öffentliche Library zu laden
  if (!userEmail || userEmail === '') {
    // Versuche zuerst direkt über ID, dann über Slug
    const byId = await loadPublicLibraryById(libraryId)
    if (byId) {
      setCachedContext(userEmail, libraryId, byId, true)
      return byId
    }
    const bySlug = await loadPublicLibraryBySlug(libraryId)
    if (bySlug) {
      setCachedContext(userEmail, libraryId, bySlug, true)
      return bySlug
    }
    return null
  }
  
  const libraries = await libService.getUserLibraries(userEmail)
  const library = libraries.find(l => l.id === libraryId)
  
  if (!library) {
    // Fallback: geteilter Zugang zur Library eines anderen Kontos. Der Kontext
    // dient dem LESEN (Galerie, Chat): dieselbe Pruefung wie jede Leseroute —
    // Mitglied jeder Rolle oder freigegebene Zugriffsanfrage. Bewusst nicht
    // `isCoCreatorOrOwner` (Mitgestalten): Bis E14 (07.12.2026) stand die hier,
    // und Lesende kamen nur durch einen Fehler in ihr durch.
    const sharedLib = await libService.getLibrary(userEmail, libraryId)
    if (sharedLib) {
      const context = await createLibraryChatContext(sharedLib)
      setCachedContext(userEmail, libraryId, context)
      return context
    }
    
    // Fallback: Oeffentliche Library laden (zuerst ueber ID, dann ueber Slug)
    const byId = await loadPublicLibraryById(libraryId, userEmail)
    if (byId) {
      setCachedContext(userEmail, libraryId, byId, true)
      return byId
    }
    const bySlug = await loadPublicLibraryBySlug(libraryId, userEmail)
    if (bySlug) {
      setCachedContext(userEmail, libraryId, bySlug, true)
      return bySlug
    }
    return null
  }

  // Prüfe Zugriff für requiresAuth Libraries
  if (library.config?.publicPublishing?.requiresAuth === true) {
    // Lesezugang: Owner, aktives Mitglied jeder Rolle oder freigegebene Anfrage
    // (Sicherheitswelle 20.12.2026; vorher Moderation/Owner oder Anfrage).
    if (!(await canReadLibrary(libraryId, userEmail))) {
      return null // Kein Zugriff
    }
  }

  const context = await createLibraryChatContext(library)
  setCachedContext(userEmail, libraryId, context)
  return context
}

async function darfTrotzPasswort(library: Library, userEmail?: string): Promise<boolean> {
  if (await besucherDarfLesen(library)) return true
  return userEmail ? canReadLibrary(library.id, userEmail) : false
}

/**
 * Lädt eine öffentliche Bibliothek direkt über ihre ID
 * Führt automatische Migration durch, wenn collectionName oder indexName fehlen.
 * Prüft Zugriff für requiresAuth Libraries.
 */
export async function loadPublicLibraryById(
  libraryId: string,
  userEmail?: string
): Promise<LibraryChatContext | null> {
  const libService = LibraryService.getInstance()
  const library = await libService.getPublicLibraryById(libraryId)
  
  if (!library) {
    return null
  }

  // Prüfe ob Library wirklich öffentlich ist
  if (library.config?.publicPublishing?.isPublic !== true) {
    return null
  }

  // Prüfe ob requiresAuth aktiv ist - wenn ja, Zugriff prüfen
  if (library.config?.publicPublishing?.requiresAuth === true) {
    if (!userEmail) {
      return null // Kein Zugriff ohne Authentifizierung
    }
    
    // Lesezugang: Owner, aktives Mitglied jeder Rolle oder freigegebene Anfrage
    if (!(await canReadLibrary(library.id, userEmail))) {
      return null // Kein Zugriff
    }
  }

  // Besucher-Passwort: Wer Lesezugang hat, braucht es nicht; alle anderen den Zugang aus dem Cookie.
  if (!(await darfTrotzPasswort(library, userEmail))) return null

  return await createLibraryChatContext(library)
}

/**
 * Lädt eine öffentliche Bibliothek nach Slug-Name
 * Führt automatische Migration durch, wenn collectionName oder indexName fehlen.
 * Prüft Zugriff für requiresAuth Libraries.
 */
export async function loadPublicLibraryBySlug(
  slugName: string,
  userEmail?: string
): Promise<LibraryChatContext | null> {
  const libService = LibraryService.getInstance()
  const library = await libService.getPublicLibraryBySlug(slugName)
  
  if (!library) {
    return null
  }

  // Prüfe ob Library wirklich öffentlich ist
  if (library.config?.publicPublishing?.isPublic !== true) {
    return null
  }

  // Prüfe ob requiresAuth aktiv ist - wenn ja, Zugriff prüfen
  if (library.config?.publicPublishing?.requiresAuth === true) {
    if (!userEmail) {
      return null // Kein Zugriff ohne Authentifizierung
    }
    
    // Lesezugang: Owner, aktives Mitglied jeder Rolle oder freigegebene Anfrage
    if (!(await canReadLibrary(library.id, userEmail))) {
      return null // Kein Zugriff
    }
  }

  // Besucher-Passwort: Wer Lesezugang hat, braucht es nicht; alle anderen den Zugang aus dem Cookie.
  if (!(await darfTrotzPasswort(library, userEmail))) return null

  return await createLibraryChatContext(library)
}


