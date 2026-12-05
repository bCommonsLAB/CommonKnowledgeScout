// @vitest-environment jsdom

import * as React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { Footer } from '@/components/home/footer'
import { CTASection } from '@/components/home/cta-section'

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>{children}</a>
  ),
}))

vi.mock('@ks/i18n/react', () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, string>) => {
      const translations: Record<string, string> = {
        'footer.transparency': 'Transparency text',
        'footer.learnMore': 'Learn more',
        'footer.privacy': 'Privacy',
        'footer.imprint': 'Imprint',
        'footer.terms': 'Terms',
        'footer.about': 'About the Project',
        'footer.documentation': 'Documentation',
        'footer.projectInfo': `Project by ${params?.crystalDesign ?? ''} and ${params?.bcommonslab ?? ''}`,
        'footer.crystalDesign': 'Crystal Design',
        'footer.bcommonslab': 'bcommonsLAB',
        'footer.collaboration': 'Collaboration text',
        'home.cta.title': 'CTA Title',
        'home.cta.description1': 'Description 1',
        'home.cta.description2': 'Description 2',
        'home.cta.buttonContact': 'Contact',
        'home.cta.buttonTalk': 'Talk',
      }
      return translations[key] ?? key
    },
  }),
}))

describe('public home links', () => {
  it('renders footer without duplicate legal links', () => {
    render(<Footer />)

    // Seit d0b3b3f (02.12.2026) traegt die grosse Fusszeile bewusst den Impressum-Link;
    // die Nutzungsbedingungen stehen unter footer.terms. Jeder Rechtslink genau einmal.
    expect(screen.getAllByText('Imprint')).toHaveLength(1)
    expect(screen.getAllByText('Privacy')).toHaveLength(1)
    expect(screen.getAllByText('Terms')).toHaveLength(1)
  })

  it('renders github cta with explicit label', () => {
    render(<CTASection />)

    expect(
      screen.getByRole('link', { name: 'View on GitHub' }).getAttribute('href')
    ).toBe('https://github.com/bCommonsLAB/CommonKnowledgeScout')
  })

  afterEach(() => {
    cleanup()
  })
})
