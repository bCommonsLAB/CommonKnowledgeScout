/**
 * Externe Adressen in `attachments_url` (Owner 20.12.2026): Eine Original-Adresse
 * bleibt, wenn sie woertlich im Quelltext steht; Cover und Bildfelder bleiben streng.
 *
 * @see src/lib/templates/externe-anhang-adresse.ts
 * @see src/lib/templates/media-existence-validator.ts
 */

import { describe, expect, it } from 'vitest'
import { istBelegteExterneAdresse } from '@/lib/templates/externe-anhang-adresse'
import { validateMediaExistence, type AvailableMediaEntry, type MediaFieldsConfig } from '@/lib/templates/media-existence-validator'

const config: MediaFieldsConfig = {
  stringFields: ['coverImageUrl'],
  arrayFields: ['galleryImageUrls', 'attachments_url'],
}
const verfuegbar: AvailableMediaEntry[] = [
  { name: 'Eintrag - Cover.jpg', mimeType: 'image/jpeg', source: 'sibling' },
  { name: 'Bericht.pdf', mimeType: 'application/pdf', source: 'sibling' },
]
const original = 'https://cdn.example.org/navigator/doc/hitzeschutzplan.pdf'
const quelltext = `---\ntitle: Hitzeschutzplan\nsources: ["${original}"]\n---\n\nKatalogeintrag.`

describe('validateMediaExistence — externe Adresse in attachments_url', () => {
  it('laesst eine https-Adresse aus dem Quelltext in attachments_url stehen und leert sie in coverImageUrl', () => {
    const meta = { coverImageUrl: original, attachments_url: [original] }
    const r = validateMediaExistence(meta, verfuegbar, config, quelltext)
    expect(r.cleanedMeta.attachments_url).toEqual([original])
    expect(r.cleanedMeta.coverImageUrl).toBeNull()
    expect(r.report.rejected).toEqual({ coverImageUrl: [original] })
    expect(r.report.externAngenommen).toEqual({ attachments_url: [original] })
  })

  it('verwirft eine Adresse, die nicht im Quelltext steht (vom Modell erfunden)', () => {
    const erfunden = 'https://cdn.example.org/navigator/doc/erfunden.pdf'
    const r = validateMediaExistence({ attachments_url: [original, erfunden, 'Bericht.pdf'] }, verfuegbar, config, quelltext)
    expect(r.cleanedMeta.attachments_url).toEqual([original, 'Bericht.pdf'])
    expect(r.report.rejected).toEqual({ attachments_url: [erfunden] })
  })

  it('verwirft jede Adresse ohne Quelltext — wie bisher', () => {
    const r = validateMediaExistence({ attachments_url: [original] }, verfuegbar, config)
    expect(r.cleanedMeta.attachments_url).toEqual([])
    expect(r.report.rejected).toEqual({ attachments_url: [original] })
    expect(r.report.externAngenommen).toEqual({})
  })

  it('Bildfelder bleiben streng, auch wenn die Adresse im Quelltext steht', () => {
    const r = validateMediaExistence({ galleryImageUrls: [original] }, verfuegbar, config, quelltext)
    expect(r.cleanedMeta.galleryImageUrls).toEqual([])
  })
})

describe('istBelegteExterneAdresse', () => {
  it('nimmt nur http(s) in attachments_url, woertlich im Quelltext', () => {
    expect(istBelegteExterneAdresse('attachments_url', original, quelltext)).toBe(true)
    expect(istBelegteExterneAdresse('attachments_url', ` ${original} `, quelltext)).toBe(true)
    expect(istBelegteExterneAdresse('coverImageUrl', original, quelltext)).toBe(false)
    expect(istBelegteExterneAdresse('attachments_url', 'blob:https://x', 'blob:https://x')).toBe(false)
    expect(istBelegteExterneAdresse('attachments_url', original, '')).toBe(false)
    expect(istBelegteExterneAdresse('attachments_url', original.toUpperCase(), quelltext)).toBe(false)
  })
})

describe('originaleAbgeschaltet — Validator nur mit Schalter gelockert', () => {
  it('nur der Wert none schaltet; Vorlagen ohne Schalter bleiben streng', async () => {
    const { originaleAbgeschaltet } = await import('@/lib/templates/externe-anhang-adresse')
    expect(originaleAbgeschaltet({ attachments_order: 'none' })).toBe(true)
    expect(originaleAbgeschaltet({ attachments_order: 'source_files' })).toBe(false)
    expect(originaleAbgeschaltet({})).toBe(false)
    // Ohne Schalter gibt phase-template keinen Quelltext weiter → Adresse bleibt Phantom
    const r = validateMediaExistence({ attachments_url: [original] }, verfuegbar, config, undefined)
    expect(r.cleanedMeta.attachments_url).toEqual([])
  })
})
