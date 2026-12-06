/**
 * Seit der Ingest die Uebersetzungen behaelt (ADR 0015), entscheidet der
 * Fingerabdruck des Originals, ob der Uebersetzungs-Job neu uebersetzt.
 */
import { describe, expect, test } from 'vitest'
import { buildSourceSnapshot, uebersetzungPasstZumOriginal } from '@/lib/doc-translations/machine-result'
import { originalTextFields } from '@/lib/doc-translations/state'

function doc(title: string, quelleVon?: string): Record<string, unknown> {
  const basis: Record<string, unknown> = { detailViewType: 'website', title, markdown: '## A\nText.\n' }
  if (quelleVon === undefined) return basis
  const snapshot = buildSourceSnapshot(originalTextFields({ ...basis, title: quelleVon }, 'website'))
  return { ...basis, translationSource: { de: snapshot } }
}

describe('uebersetzungPasstZumOriginal', () => {
  test('gleiches Original: passt', () => {
    expect(uebersetzungPasstZumOriginal(doc('Titel', 'Titel'), 'website', 'de')).toBe(true)
  })

  test('geaendertes Original: passt nicht mehr', () => {
    expect(uebersetzungPasstZumOriginal(doc('Neuer Titel', 'Titel'), 'website', 'de')).toBe(false)
  })

  test('ohne gespeicherten Fingerabdruck (Bestand): gilt wie bisher', () => {
    expect(uebersetzungPasstZumOriginal(doc('Titel'), 'website', 'de')).toBe(true)
  })
})
