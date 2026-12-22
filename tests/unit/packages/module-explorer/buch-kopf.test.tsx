// @vitest-environment jsdom
/** Kopf der Buchansicht: Titel vor dem Bild, jede Angabe einmal, mit und ohne Bild dieselben Angaben. */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { BuchKopf } from '../../../../packages/module-explorer/src/gallery/components/book-detail/buch-kopf'
import { SchlichtesBild } from '@ks/module-explorer/react'
import { mapToBookDetail } from '@ks/module-explorer'

vi.mock('@ks/i18n/react', () => ({ useTranslation: () => ({ t: (k: string) => k, locale: 'de' }) }))
afterEach(() => cleanup())

const meta = { title: 'Klimaplan', authors: ['Amt für Klima'], year: 2024, pages: 80, docType: 'Bericht', language: 'de', topics: ['Hitze'] }
const kopf = (extra: Record<string, unknown>) =>
  render(<BuchKopf data={mapToBookDetail({ docMetaJson: { ...meta, ...extra } })} Bild={SchlichtesBild} />).container

describe('BuchKopf', () => {
  it('stellt den Titel ueber das Bild und nennt jede Angabe einmal', () => {
    const c = kopf({ coverImageUrl: 'https://bild.example/a.png' })
    const h1 = c.querySelector('h1')!
    const bild = c.querySelector('img')!
    expect(h1.compareDocumentPosition(bild) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(c.textContent!.split('Bericht')).toHaveLength(2)
    expect(c.textContent).toContain('Hitze')
  })

  it('zeigt ohne Bild dieselben Angaben, auch die Autoren', () => {
    const c = kopf({})
    expect(c.querySelector('img')).toBeNull()
    for (const s of ['Klimaplan', 'Amt für Klima', '2024', '80 Seiten', 'Bericht', 'DE']) expect(c.textContent).toContain(s)
  })
})
