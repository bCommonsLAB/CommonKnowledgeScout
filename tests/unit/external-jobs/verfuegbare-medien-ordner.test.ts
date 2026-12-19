/**
 * Waechter (Befund 19.12.2026, Library Wissen): Die Template-Phase gibt dem
 * Loader BEIDE Orte — den Ordner der Quelle und den Twin-Ordner.
 *
 * Vorher bekam der Loader nur `targetParentId` — den Twin-Ordner, sobald einer
 * besteht. Die Bilder neben der Quelle fehlten in der Liste, der Validator
 * setzte `coverImageUrl: bild-01.webp` auf null, und der Ingest fand kein
 * Cover (`cover_source: none`).
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

const QUELLE = fs.readFileSync(path.join(process.cwd(), 'src/lib/external-jobs/phase-template.ts'), 'utf8')

describe('Verfuegbare Medien: Ordner der Quelle und Twin-Ordner', () => {
  it('gibt parentId aus der Quelle und den Twin-Ordner getrennt weiter', () => {
    const start = QUELLE.indexOf('loadAvailableMediaForSource({')
    expect(start).toBeGreaterThan(-1)
    const aufruf = QUELLE.slice(start, QUELLE.indexOf('})', start))
    expect(aufruf).toContain('parentId: quellOrdnerId')
    expect(aufruf).toContain('twinFolderId: twinOrdnerId')
    expect(aufruf).not.toMatch(/parentId:\s*targetParentId/)
  })
})
