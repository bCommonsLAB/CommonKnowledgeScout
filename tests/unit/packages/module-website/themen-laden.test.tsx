// @vitest-environment jsdom
/**
 * Ladeanzeige der Themenuebersicht (04.12.2026): Eine Berechnung dauert eine Minute und
 * laenger — die Anzeige dreht eine Punktwolke und nennt den juengsten Schritt des Servers.
 */
import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import type { ChatProcessingStep } from '@ks/contracts'
import { WebsiteThemenLaden } from '@ks/module-website/react'

afterEach(cleanup)

describe('WebsiteThemenLaden', () => {
  it('zeigt die drehende Wolke und den Ladetext, auch bevor der Server etwas meldet', () => {
    const { container } = render(<WebsiteThemenLaden schritte={[]} />)
    const wolke = container.querySelector('[data-themen-wolke]')
    expect(wolke?.getAttribute('class')).toContain('animate-spin')
    expect(wolke?.getAttribute('class')).toContain('motion-reduce:animate-none')
    expect(container.querySelector('[role="status"]')?.textContent).not.toBe('')
    expect(container.querySelector('[data-themen-schritt]')).toBeNull()
  })

  it('nennt den juengsten Schritt des Servers', () => {
    const schritte = [
      { type: 'cache_check_complete', found: false },
      { type: 'llm_start', model: 'm' },
    ] as ChatProcessingStep[]
    const { container, rerender } = render(<WebsiteThemenLaden schritte={schritte.slice(0, 1)} />)
    const erster = container.querySelector('[data-themen-schritt]')?.textContent
    expect(erster).toBeTruthy()
    rerender(<WebsiteThemenLaden schritte={schritte} />)
    const zweiter = container.querySelector('[data-themen-schritt]')?.textContent
    expect(zweiter).toBeTruthy()
    expect(zweiter).not.toBe(erster)
  })
})
