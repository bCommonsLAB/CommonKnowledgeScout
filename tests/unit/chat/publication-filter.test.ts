/**
 * @fileoverview Unit-Tests fuer publication-filter Helper.
 *
 * Getestet wird ausschliesslich das pure Filter-Fragment (`publicationVisibilityFilter`).
 * `canSeeDrafts` und `maybePublicationFilter` rufen `isModeratorOrOwner` auf,
 * das wiederum auf den `LibraryService` zugreift – das ist Integrationsumfang
 * und wird ueber die manuelle E2E-Sequenz abgedeckt, nicht hier.
 *
 * Wichtigster invarianter Check:
 *  - Das Fragment muss `$ne: 'draft'` verwenden, NICHT `'published'` oder
 *    eine Whitelist. Sonst wuerden Bestandsdokumente OHNE
 *    `publication.status` faelschlich rausgefiltert (lax/backwards-compatible
 *    Anforderung).
 */

import { describe, expect, test } from 'vitest'
import { publicationVisibilityFilter } from '@/lib/chat/publication-filter'
import { inMongoFilter } from '@/lib/repositories/index-filter-mongo'

// Seit Welle P6 liefert der Helfer eine Filter-Beschreibung; geprueft wird
// das MongoDB-Objekt, das daraus entsteht (unveraendert gegenueber vorher).
const alsMongo = () => inMongoFilter(publicationVisibilityFilter()) as Record<string, { $ne?: unknown }>

describe('publicationVisibilityFilter', () => {
  test('liefert ein Filter-Fragment auf docMetaJson.publication.status', () => {
    expect(alsMongo()).toEqual({
      'docMetaJson.publication.status': { $ne: 'draft' },
      // E16/F3: interne Dateien nur fuer den Kreis; fehlendes Feld bleibt sichtbar.
      'docMetaJson.freigabe': { $ne: 'intern' },
    })
  })

  test('verwendet $ne: "draft" – damit fehlende Felder NICHT gefiltert werden', () => {
    const condition = alsMongo()['docMetaJson.publication.status']
    expect(condition).toBeDefined()
    expect(condition.$ne).toBe('draft')
    // Negative-Assertion: keine Whitelist via $eq oder $in, sonst kippt die
    // Backwards-Compat-Regel.
    expect(condition).not.toHaveProperty('$eq')
    expect(condition).not.toHaveProperty('$in')
  })

  test('liefert bei jedem Aufruf eine neue Objekt-Instanz (no shared mutation)', () => {
    const a = publicationVisibilityFilter()
    const b = publicationVisibilityFilter()
    expect(a).not.toBe(b)
    expect(a).toEqual(b)
  })
})
