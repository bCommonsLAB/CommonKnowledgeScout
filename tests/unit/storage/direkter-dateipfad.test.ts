// @vitest-environment node
/** Direkter Dateipfad beim Hochladen: nur lokale Libraries, nur im Library-Ordner. */
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { LibraryGrenzeFehler } from '@/lib/storage/library-grenze'
import { direkterDateipfad } from '@/lib/storage/direkter-dateipfad'

const id = (pfad: string) => Buffer.from(pfad).toString('base64')
let wurzel: string
let ordner: string

beforeEach(async () => {
  wurzel = await mkdtemp(path.join(os.tmpdir(), 'ks-direkt-'))
  ordner = path.join(wurzel, 'lib')
  await mkdir(ordner)
  await writeFile(path.join(ordner, 'Teil..2.pdf'), 'innen')
  await writeFile(path.join(wurzel, 'aussen.pdf'), 'aussen')
  await symlink(path.join(wurzel, 'aussen.pdf'), path.join(ordner, 'link.pdf'))
})
afterEach(() => rm(wurzel, { recursive: true, force: true }))

it('nennt den Pfad einer Datei einer lokalen Library', async () => {
  expect(await direkterDateipfad({ type: 'local', path: ordner }, id('Teil..2.pdf'))).toBe(path.join(ordner, 'Teil..2.pdf'))
  expect(await direkterDateipfad({ type: 'local', path: ordner }, 'root')).toBeNull()
})

it.each(['onedrive', 'nextcloud', 'helfer'] as const)('%s: nie ein Pfad auf diesem Rechner, auch wenn es dort eine Datei gibt', async (type) => {
  expect(await direkterDateipfad({ type, path: ordner }, id('Teil..2.pdf'))).toBeNull()
})

it.each(['../aussen.pdf', 'link.pdf'])('weist %s ab', async (ziel) => {
  await expect(direkterDateipfad({ type: 'local', path: ordner }, id(ziel))).rejects.toBeInstanceOf(LibraryGrenzeFehler)
})
