/**
 * @fileoverview Supported Library Types - Storage Provider Type Definitions
 * 
 * @description
 * Central definition of supported library types for storage providers. Used by
 * StorageFactory and StorageContext to validate and create appropriate providers.
 * Supports 'local', 'onedrive', 'nextcloud', 'inbox' (intern) and 'helfer' (H3b).
 * 
 * @module storage
 * 
 * @exports
 * - SUPPORTED_LIBRARY_TYPES: Array of supported library types
 * - SupportedLibraryType: Type for supported library types
 * - isSupportedLibraryType: Type guard function
 * - getSupportedLibraryTypesString: Helper function for UI display
 * 
 * @usedIn
 * - src/lib/storage/storage-factory.ts: Factory uses types for validation
 * - src/contexts/storage-context.tsx: Context uses types for validation
 * - src/hooks/use-storage-provider.tsx: Hook uses types for validation
 * 
 * @dependencies
 * - None (pure type definitions and utilities)
 */

// 'inbox': interner Blob-Inbox-Provider (ADR-0004 II) — von der Factory konstruierbar,
// aber NICHT in den Library-Anlage-/Settings-Formularen waehlbar (Guardrail).
// 'helfer' (Welle H3b): „Dateien bei den Helfern“ — die Web-Instanz hat keinen
// Speicherzugang, jede Desktop-App liest den Ordner ihres Rechners.
export const SUPPORTED_LIBRARY_TYPES = ['local', 'onedrive', 'nextcloud', 'inbox', 'helfer'] as const;
export type SupportedLibraryType = typeof SUPPORTED_LIBRARY_TYPES[number];

/**
 * Hilfsfunktion zur Überprüfung ob ein Bibliothekstyp unterstützt ist
 */
export const isSupportedLibraryType = (type: string): type is SupportedLibraryType => {
  return SUPPORTED_LIBRARY_TYPES.includes(type as SupportedLibraryType);
};

/**
 * Gibt eine benutzerfreundliche Liste der unterstützten Typen zurück
 */
export const getSupportedLibraryTypesString = (): string => {
  return SUPPORTED_LIBRARY_TYPES.join(', ');
};

/**
 * Prueft einen Speichertyp, den eine Person in den Einstellungen setzt
 * (Welle H3b). Antwort: `null` oder der Grund der Ablehnung. 'inbox' ist
 * intern; 'helfer' nur an einer Instanz mit mehreren Nutzern (Web-Instanz) —
 * auf dem Geraet gibt es niemanden, bei dem die Dateien liegen koennten.
 */
export function grundGegenSpeichertyp(type: unknown, mehrereNutzer: boolean): string | null {
  if (typeof type !== 'string' || !isSupportedLibraryType(type)) {
    return `Unbekannter Speichertyp ${JSON.stringify(type)}. Möglich: local, onedrive, nextcloud, helfer.`
  }
  switch (type) {
    case 'local':
    case 'onedrive':
    case 'nextcloud':
      return null
    case 'helfer':
      return mehrereNutzer ? null : '„Dateien bei den Helfern“ gibt es nur an einer Web-Instanz mit mehreren Personen.'
    case 'inbox':
      return 'Der Speichertyp „inbox“ ist intern und lässt sich nicht wählen.'
    default: {
      const unbekannt: never = type
      return `Unbekannter Speichertyp ${JSON.stringify(unbekannt)}.`
    }
  }
}
