/**
 * Welle O2: Der Modus der Medienablage kommt aus KS_MEDIA_MODE und muss
 * ausdruecklich gesetzt sein; fehlend oder unbekannt ist ein Fehler, kein
 * stiller Rueckfall auf "azure". Im Modus "lokal" ist KS_MEDIA_DIR Pflicht.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@azure/storage-blob', () => ({
  BlobServiceClient: {
    fromConnectionString: () => ({ accountName: 'konto', getContainerClient: () => ({}) }),
  },
}))

import { getMediaDir, getMediaMode, parseMediaDir, parseMediaMode } from '@/lib/media/mode'
import { createMediaStore, createWebsiteMediaStore, resolveMediaConfig } from '@/lib/media/create-media-store'
import { AzureMediaStore } from '@/lib/media/azure-media-store'
import { LocalMediaStore } from '@/lib/media/local-media-store'

const ABS_DIR = process.platform === 'win32' ? 'C:\\ks\\medien' : '/var/ks/medien'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('parseMediaMode', () => {
  it('kennt genau die Modi azure und lokal', () => {
    expect(parseMediaMode('azure')).toBe('azure')
    expect(parseMediaMode(' lokal\n')).toBe('lokal')
  })

  it('wirft bei fehlendem oder leerem Wert und nennt die Variable', () => {
    for (const value of [undefined, '', '  ']) {
      expect(() => parseMediaMode(value)).toThrow(/KS_MEDIA_MODE ist nicht gesetzt/)
    }
  })

  it('wirft bei unbekanntem Wert, auch bei anderer Schreibweise', () => {
    for (const value of ['Azure', 'LOKAL', 'local', 'blob', 'fs']) {
      expect(() => parseMediaMode(value), value).toThrow(/ist unbekannt/)
    }
  })
})

describe('getMediaMode', () => {
  it('liest frisch aus der Umgebung und wirft ohne Wert', () => {
    vi.stubEnv('KS_MEDIA_MODE', 'lokal')
    expect(getMediaMode()).toBe('lokal')
    vi.stubEnv('KS_MEDIA_MODE', undefined)
    expect(() => getMediaMode()).toThrow(/KS_MEDIA_MODE ist nicht gesetzt/)
  })
})

describe('KS_MEDIA_DIR', () => {
  it('verlangt einen absoluten Pfad', () => {
    expect(parseMediaDir(ABS_DIR)).toBe(ABS_DIR)
    expect(() => parseMediaDir(undefined)).toThrow(/KS_MEDIA_DIR ist nicht gesetzt/)
    expect(() => parseMediaDir('medien')).toThrow(/kein absoluter Pfad/)
  })

  it('wird aus der Umgebung gelesen', () => {
    vi.stubEnv('KS_MEDIA_DIR', ABS_DIR)
    expect(getMediaDir()).toBe(ABS_DIR)
  })
})

describe('Wahl der Ablage', () => {
  it('azure: Azure-Ablage aus Library-Konfiguration bzw. Umgebung, wie bisher', () => {
    vi.stubEnv('KS_MEDIA_MODE', 'azure')
    vi.stubEnv('AZURE_STORAGE_CONNECTION_STRING', 'AccountName=konto;AccountKey=x')
    vi.stubEnv('AZURE_STORAGE_CONTAINER_NAME', 'ingest')
    const store = createMediaStore()
    expect(store).toBeInstanceOf(AzureMediaStore)
    expect(store.containerName).toBe('ingest')
    expect(resolveMediaConfig()).toEqual({ mode: 'azure', containerName: 'ingest' })
    expect(store.getBlobUrl('lib/books/f/a.png')).toBe('https://konto.blob.core.windows.net/ingest/lib/books/f/a.png')
  })

  it('azure ohne Container: nicht eingerichtet (null), wie bisher', () => {
    vi.stubEnv('KS_MEDIA_MODE', 'azure')
    vi.stubEnv('AZURE_STORAGE_CONNECTION_STRING', '')
    vi.stubEnv('AZURE_STORAGE_CONTAINER_NAME', '')
    expect(resolveMediaConfig()).toBeNull()
    expect(createMediaStore().isConfigured()).toBe(false)
  })

  it('lokal: Ordner-Ablage, Azure-Werte spielen keine Rolle', () => {
    vi.stubEnv('KS_MEDIA_MODE', 'lokal')
    vi.stubEnv('KS_MEDIA_DIR', ABS_DIR)
    vi.stubEnv('AZURE_STORAGE_CONNECTION_STRING', 'AccountName=konto;AccountKey=x')
    expect(createMediaStore()).toBeInstanceOf(LocalMediaStore)
    expect(createWebsiteMediaStore()).toBeInstanceOf(LocalMediaStore)
    expect(resolveMediaConfig()).toEqual({ mode: 'lokal', containerName: 'lokal' })
  })

  it('lokal ohne KS_MEDIA_DIR: Fehler statt Rueckfall', () => {
    vi.stubEnv('KS_MEDIA_MODE', 'lokal')
    vi.stubEnv('KS_MEDIA_DIR', undefined)
    expect(() => createMediaStore()).toThrow(/KS_MEDIA_DIR/)
    expect(() => resolveMediaConfig()).toThrow(/KS_MEDIA_DIR/)
  })

  it('ohne Modus wirft jeder Einstieg', () => {
    vi.stubEnv('KS_MEDIA_MODE', undefined)
    expect(() => createMediaStore()).toThrow(/KS_MEDIA_MODE/)
    expect(() => createWebsiteMediaStore()).toThrow(/KS_MEDIA_MODE/)
    expect(() => resolveMediaConfig()).toThrow(/KS_MEDIA_MODE/)
  })
})
