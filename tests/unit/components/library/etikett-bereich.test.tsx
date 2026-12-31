// @vitest-environment jsdom
/** QR-Code und Etikett im Steckbrief: Inhalt, Druck, Größe, Schließen ohne Nebenwirkung. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { t as uebersetze } from '@ks/i18n'

const h = vi.hoisted(() => ({ slug: 'geraete' as string | undefined, logo: undefined as string | undefined }))
vi.mock('@ks/i18n/react', () => ({ useTranslation: () => ({ t: (k: string, p?: Record<string, string | number>) => uebersetze('de', k, p), locale: 'de' }) }))
vi.mock('@ks/shell/react', () => ({ useLibraries: () => [{ id: 'l1', config: { publicPublishing: { slugName: h.slug, logoUrl: h.logo } } }] }))
vi.mock('react-qr-code', () => ({ default: ({ value }: { value: string }) => <svg data-qr={value} /> }))

import { EtikettBereich } from '@/components/library/etikett/etikett-bereich'

const aussen = vi.fn()
const zeige = () => render(<div onClick={aussen}><EtikettBereich libraryId="l1" docSlug="pc-17" titel="Modell X" art="Desktop-PC" /></div>)
const oeffne = () => { fireEvent.click(screen.getByRole('button', { name: 'Etikett drucken' })); aussen.mockClear() }

beforeEach(() => { h.slug = 'geraete'; h.logo = undefined; aussen.mockClear(); window.print = vi.fn() })
afterEach(cleanup)

describe('EtikettBereich', () => {
  it('zeigt den QR-Code zur öffentlichen Seite', () => {
    zeige()
    expect(document.querySelector('[data-qr]')?.getAttribute('data-qr')).toBe(`${window.location.origin}/explore/geraete?doc=pc-17`)
  })
  it('zeigt nichts, wenn die Library keine öffentliche Adresse hat', () => {
    h.slug = undefined
    zeige()
    expect(document.querySelector('[data-qr]')).toBeNull()
  })
  it('druckt ein Etikett mit Modell, Art und Kennung in der gewählten Größe', () => {
    zeige(); oeffne()
    const etikett = document.querySelector<HTMLElement>('body > [data-etikett-druck] [data-etikett]')!
    expect(etikett.textContent).toBe('Modell XDesktop-PCpc-17')
    fireEvent.change(screen.getByLabelText('Etikettengröße'), { target: { value: '50x30' } })
    expect(etikett.style.width).toBe('50mm')
    fireEvent.click(screen.getByRole('button', { name: 'Drucken' }))
    expect(window.print).toHaveBeenCalledTimes(1)
    expect(aussen).not.toHaveBeenCalled()
  })
  it('druckt mit dem Logo der Library erst, wenn es geladen ist', () => {
    h.logo = 'https://example.org/logo.png'
    zeige(); oeffne()
    const logo = document.querySelector<HTMLImageElement>('[data-etikett] img')!
    const drucken = screen.getByRole('button', { name: 'Drucken' }) as HTMLButtonElement
    expect(logo.src).toBe('https://example.org/logo.png')
    expect(drucken.disabled).toBe(true)
    fireEvent.load(logo)
    expect(drucken.disabled).toBe(false)
  })
  it('sagt es, wenn das Logo nicht lädt, und druckt dann ohne', () => {
    h.logo = 'https://example.org/weg.png'
    zeige(); oeffne()
    fireEvent.error(document.querySelector('[data-etikett] img')!)
    expect(document.querySelector('[data-etikett] img')).toBeNull()
    expect(screen.getByText(/Logo konnte nicht geladen werden/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Drucken' }) as HTMLButtonElement).disabled).toBe(false)
  })
  it('Escape schließt nur die Vorschau, nicht die Detailansicht', () => {
    const detail = vi.fn()
    window.addEventListener('keydown', detail)
    zeige(); oeffne()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    window.removeEventListener('keydown', detail)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(detail).not.toHaveBeenCalled()
  })
})
