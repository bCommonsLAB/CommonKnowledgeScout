/**
 * Char-Tests fuer die Storage-Settings-Komponenten (Archive · 1 Quelle).
 *
 * Seit Teil A des Plans speicher-verbindungen-und-library-anlage waehlt der
 * Wizard eine Speicher-Verbindung des Kontos statt Zugangsdaten einzugeben;
 * die NextcloudSection und der OAuth-Resume des Wizards sind entfallen.
 */

import { describe, it, expect } from 'vitest'

// Der erste Import der Komponente dauert allein 11-15 s; in der ganzen Suite
// (seit den PGlite-Vertragstests schwerer) reisst die globale Grenze von 15 s.
// Darum eine eigene Grenze nur fuer diese Lade-Tests, nicht fuer alle.
const LADEGRENZE_MS = 60_000

describe('Storage-Komponenten Export-Kontrakt', { timeout: LADEGRENZE_MS }, () => {
  it('StorageWizard ist als named export definiert', async () => {
    const mod = await import('@/components/settings/storage/storage-wizard')
    expect(typeof mod.StorageWizard).toBe('function')
    expect(mod.default).toBeUndefined()
  })

  it('ConnectionPicker ist als named export definiert und verweist auf die Konto-Seite', async () => {
    const mod = await import('@/components/settings/storage/connection-picker')
    expect(typeof mod.ConnectionPicker).toBe('function')
    expect(mod.STORAGE_CONNECTIONS_HREF).toBe('/settings/account/storage-connections')
    expect(mod.default).toBeUndefined()
  })

  it('Wizard-Schritte Verzeichnis und Test sind named exports', async () => {
    const mod = await import('@/components/settings/storage/storage-wizard-steps')
    expect(typeof mod.DirectoryStep).toBe('function')
    expect(typeof mod.TestStep).toBe('function')
  })
})
