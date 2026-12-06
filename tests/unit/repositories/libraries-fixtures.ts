/**
 * Daten der Contract-Tests `libraries` (Welle P2): Libraries in der Form, wie
 * sie im MongoDB-Dokument eines Kontos stehen.
 */
import type { Library } from '@/types/library'

export const BESITZER = 'owner@example.org'
export const ANDERE = 'andere@example.org'
export const TABELLEN = ['libraries', 'library_accounts']

/** Eine Library mit verschachtelter Konfiguration (Listen, Zahlen, Wahrheitswerte). */
export function library(id: string, config: Record<string, unknown> = {}, ueber: Partial<Library> = {}): Library {
  return {
    id,
    label: `Library ${id}`,
    path: `/daten/${id}`,
    type: 'local',
    isEnabled: true,
    transcription: 'shadowTwin',
    config: {
      chat: { gallery: { facets: [{ metaKey: 'year', label: 'Jahr', type: 'number' }] } },
      scanExcludeGlobs: ['**/.git/**'],
      ingestSourceAppendix: false,
      ...config,
    },
    ...ueber,
  } as Library
}

/** Library mit Veroeffentlichungs-Angaben unter `config.publicPublishing`. */
export function oeffentlich(id: string, publicPublishing: Record<string, unknown>, adresse?: Record<string, unknown>): Library {
  return library(id, { publicPublishing: { publicName: `Oeffentlich ${id}`, ...publicPublishing }, ...(adresse ? { adresse } : {}) })
}

export const zeit = (sekunde: number) => new Date(Date.UTC(2026, 11, 6, 12, 0, sekunde))
