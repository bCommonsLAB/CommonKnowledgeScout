// @vitest-environment jsdom
/**
 * `IconByName`: Lucide-Symbol nach Namen, ohne den ganzen Satz fest einzubinden
 * (Analyse `docs/analysis/ladezeiten-und-nachladen.md`, Welle L1).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { cleanup, render, waitFor } from '@testing-library/react'
import { BookOpen } from 'lucide-react'
import { BUILT_IN_ICONS, IconByName } from '@/components/shared/icon-by-name'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

const klasse = (container: HTMLElement) => container.querySelector('svg')?.getAttribute('class') ?? ''

describe('IconByName', () => {
  it('ohne Namen steht das Ersatz-Symbol', () => {
    const { container } = render(<IconByName fallback={BookOpen} className="h-5" />)
    expect(klasse(container)).toContain('lucide-book-open')
    expect(klasse(container)).toContain('h-5')
  })

  it('ein Name aus der festen Liste steht sofort', () => {
    const { container } = render(<IconByName name="Leaf" fallback={BookOpen} />)
    expect(klasse(container)).toContain('lucide-leaf')
  })

  it('ein Name ausserhalb der Liste wird nachgeladen; bis dahin steht das Ersatz-Symbol', async () => {
    expect(BUILT_IN_ICONS.Rocket).toBeUndefined()
    const { container } = render(<IconByName name="Rocket" fallback={BookOpen} />)
    await waitFor(() => expect(klasse(container)).toContain('lucide-rocket'))
  })

  it('ein unbekannter Name meldet sich und zeigt das Ersatz-Symbol', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { container } = render(<IconByName name="GibtEsNicht" fallback={BookOpen} />)
    await waitFor(() => expect(warn).toHaveBeenCalledTimes(1))
    expect(String(warn.mock.calls[0][0])).toContain('GibtEsNicht')
    expect(klasse(container)).toContain('lucide-book-open')
  })

  it('ein Helfer der Bibliothek ist kein Symbol (createLucideIcon ist eine Funktion)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { container } = render(<IconByName name="createLucideIcon" fallback={BookOpen} />)
    await waitFor(() => expect(warn).toHaveBeenCalled())
    expect(klasse(container)).toContain('lucide-book-open')
  })
})

/** Alle Quelltext-Dateien unter einem Ordner. */
function quelltexte(ordner: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(ordner)) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue
    const pfad = join(ordner, name)
    if (statSync(pfad).isDirectory()) out.push(...quelltexte(pfad))
    else if (/\.(ts|tsx)$/.test(name)) out.push(pfad)
  }
  return out
}

describe('Waechter: Gewicht des ersten Codes', () => {
  const wurzel = process.cwd()
  const dateien = [...quelltexte(join(wurzel, 'src')), ...quelltexte(join(wurzel, 'packages'))]
  const pfad = (datei: string) => relative(wurzel, datei).split(sep).join('/')

  it('den ganzen Lucide-Satz haelt nur die nachgeladene Datei', () => {
    const treffer = dateien
      .filter((datei) => /import\s+\*\s+as\s+\w+\s+from\s+['"]lucide-react['"]/.test(readFileSync(datei, 'utf8')))
      .map(pfad)
    expect(treffer).toEqual(['src/components/shared/icon-by-name-full-set.tsx'])
  })

  it('das Layout (Server-Komponente) holt keine Sammel-Einstiege mit Client-Bausteinen', () => {
    // Ein Sammel-Einstieg in einer Server-Komponente zieht ALLE Client-Bausteine dahinter in den ersten Code.
    const quelle = readFileSync(join(wurzel, 'src/app/layout.tsx'), 'utf8')
    for (const einstieg of ['@ks/ui', '@ks/module-explorer/react', '@ks/module-story/react', '@ks/module-website/react', '@ks/viewers']) {
      expect(quelle.includes(`from '${einstieg}'`) || quelle.includes(`from "${einstieg}"`), einstieg).toBe(false)
    }
  })

  it('die Logger-Bruecke im Layout holt nicht den Sammel-Einstieg von @ks/viewers', () => {
    const quelle = readFileSync(join(wurzel, 'src/components/providers/viewer-logger-bridge.tsx'), 'utf8')
    expect(quelle).toContain("from '@ks/viewers/logger'")
    expect(quelle).not.toMatch(/from\s+['"]@ks\/viewers['"]/)
  })
})
