/**
 * Unit-Tests fuer die Kennung eines lokalen Library-Ordners.
 *
 * Unter `.knowledgescout/library.json` liegt entweder der alte Identity-Marker
 * oder die Library-Datei nach ADR 0015. Befund der Probe Stufe 2 (05.12.2026):
 * Der lokale Speicher wies die Library-Datei als „ungueltiger Marker" ab —
 * jeder Zugriff auf die Library scheiterte.
 */

import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { promises as fs } from 'node:fs'
import * as os from 'node:os'
import * as pathLib from 'node:path'
import { IDENTITY_DIR_NAME, IDENTITY_FILE_NAME, readIdentityMarker } from '@/lib/storage/library-identity'
import {
  ensureOwnerFolderIdentity,
  readFolderIdentityFile,
  validateFolderIdentity,
} from '@/lib/storage/folder-identity'
import { baueLibraryDatei, serialisiereLibraryDatei } from '@/lib/library/library-datei-format'
import type { Library } from '@/types/library'

const OWNER = { libraryId: 'lib_neu', label: 'Neu', ownerEmail: 'owner@example.com' }

function libraryDateiText(id: string): string {
  const library = { id, label: 'Original', isEnabled: true, transcription: 'shadowTwin', config: {} } as unknown as Library
  return serialisiereLibraryDatei(baueLibraryDatei(library))
}

describe('folder-identity', () => {
  let tmpRoot: string
  let filePath: string

  async function schreibe(text: string): Promise<void> {
    await fs.mkdir(pathLib.join(tmpRoot, IDENTITY_DIR_NAME), { recursive: true })
    await fs.writeFile(filePath, text, 'utf8')
  }

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(pathLib.join(os.tmpdir(), 'cks-folder-identity-'))
    filePath = pathLib.join(tmpRoot, IDENTITY_DIR_NAME, IDENTITY_FILE_NAME)
  })

  afterEach(async () => {
    await fs.rm(tmpRoot, { recursive: true, force: true })
  })

  describe('readFolderIdentityFile', () => {
    it('meldet missing, wenn keine Datei liegt', async () => {
      expect(await readFolderIdentityFile(tmpRoot)).toEqual({ kind: 'missing' })
    })

    it('erkennt die Library-Datei und liest ihre Kennung', async () => {
      await schreibe(libraryDateiText('lib_original'))
      expect(await readFolderIdentityFile(tmpRoot)).toEqual({ kind: 'library-file', libraryId: 'lib_original' })
    })

    it('meldet eine Library-Datei ohne library.id mit libraryId null', async () => {
      await schreibe(JSON.stringify({ format: 'knowledgescout.library', formatVersion: 1 }))
      expect(await readFolderIdentityFile(tmpRoot)).toEqual({ kind: 'library-file', libraryId: null })
    })

    it('behandelt den alten Marker und kaputtes JSON als marker', async () => {
      await schreibe(JSON.stringify({ schemaVersion: 1, libraryId: 'lib_x' }))
      expect(await readFolderIdentityFile(tmpRoot)).toEqual({ kind: 'marker' })
      await schreibe('kein json')
      expect(await readFolderIdentityFile(tmpRoot)).toEqual({ kind: 'marker' })
    })
  })

  describe('ensureOwnerFolderIdentity', () => {
    it('legt im leeren Ordner den Marker an', async () => {
      await ensureOwnerFolderIdentity(tmpRoot, OWNER)
      expect((await readIdentityMarker(tmpRoot))?.libraryId).toBe('lib_neu')
    })

    it('laesst die Library-Datei der eigenen Library unveraendert', async () => {
      const text = libraryDateiText('lib_neu')
      await schreibe(text)
      await ensureOwnerFolderIdentity(tmpRoot, OWNER)
      expect(await fs.readFile(filePath, 'utf8')).toBe(text)
    })

    it('laesst die Library-Datei einer fremden Library unveraendert und wirft nicht', async () => {
      const text = libraryDateiText('lib_original')
      await schreibe(text)
      await expect(ensureOwnerFolderIdentity(tmpRoot, OWNER)).resolves.toBeUndefined()
      expect(await fs.readFile(filePath, 'utf8')).toBe(text)
    })

    it('wirft weiterhin bei einem alten Marker mit fremder Kennung', async () => {
      await ensureOwnerFolderIdentity(tmpRoot, { ...OWNER, libraryId: 'lib_original' })
      await expect(ensureOwnerFolderIdentity(tmpRoot, OWNER)).rejects.toThrow(/anderen Library zugeordnet/)
    })

    it('wirft weiterhin bei kaputtem JSON', async () => {
      await schreibe('kein json')
      await expect(ensureOwnerFolderIdentity(tmpRoot, OWNER)).rejects.toThrow(/kein gueltiges JSON/)
    })
  })

  describe('validateFolderIdentity', () => {
    it('nimmt die Library-Datei mit passender Kennung an', async () => {
      await schreibe(libraryDateiText('lib_neu'))
      expect(await validateFolderIdentity(tmpRoot, 'lib_neu')).toEqual({ ok: true })
    })

    it('weist die Library-Datei mit fremder Kennung ab', async () => {
      await schreibe(libraryDateiText('lib_original'))
      expect(await validateFolderIdentity(tmpRoot, 'lib_neu')).toMatchObject({
        ok: false,
        reason: 'mismatch',
        actualLibraryId: 'lib_original',
      })
    })

    it('weist die Library-Datei ohne Kennung ab', async () => {
      await schreibe(JSON.stringify({ format: 'knowledgescout.library', formatVersion: 1 }))
      expect(await validateFolderIdentity(tmpRoot, 'lib_neu')).toMatchObject({ ok: false, reason: 'invalid-schema' })
    })

    it('prueft den alten Marker wie bisher', async () => {
      await ensureOwnerFolderIdentity(tmpRoot, OWNER)
      expect(await validateFolderIdentity(tmpRoot, 'lib_neu')).toEqual({ ok: true })
      expect(await validateFolderIdentity(tmpRoot, 'lib_anders')).toMatchObject({ ok: false, reason: 'mismatch' })
    })

    it('meldet missing, wenn keine Datei liegt', async () => {
      expect(await validateFolderIdentity(tmpRoot, 'lib_neu')).toMatchObject({ ok: false, reason: 'missing' })
    })
  })
})
