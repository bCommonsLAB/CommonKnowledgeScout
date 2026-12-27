// @vitest-environment jsdom
/**
 * Waechter: Die Personen-Zeile aus dem Galerie-Paket braucht ausserhalb der
 * Galerie ihren Gastgeber. Bewusst OHNE Attrappe fuer den Gastgeber: Der Test
 * der Zeile selbst ersetzt ihn und konnte den Absturz der Archiv-Vorschau
 * deshalb nicht sehen (Befund 27.12.2026).
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

vi.mock('../../../../packages/module-explorer/src/gallery/hooks/use-library-role', () => ({
  useLibraryRole: () => ({ isMember: true }),
}))

import { ArchivStueckPersonen } from '@/components/library/file-preview/archiv-stueck-personen'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('Personen-Zeile im Archiv', () => {
  it('rendert ohne Galerie-Montagepunkt und fragt die eigene Instanz', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      hochgeladen: { stand: 'bekannt', name: 'Anna Beispiel' }, aufbereitet: { stand: 'noch_nicht' },
    })))
    vi.stubGlobal('fetch', fetchMock)
    render(<ArchivStueckPersonen libraryId="lib" fileId="d1" fileName="a.pdf" />)
    expect(await screen.findByText(/Anna Beispiel/)).toBeTruthy()
    expect(String((fetchMock.mock.calls as unknown[][])[0]?.[0])).toBe('/api/library/lib/stueck-personen?sourceId=d1&name=a.pdf')
  })

  it('niemand in der App holt die Zeile am Gastgeber vorbei', () => {
    const wurzel = join(process.cwd(), 'src')
    const importiert = /import\s*(?:type\s*)?\{[^}]*\bStueckPersonenZeile\b[^}]*\}\s*from\s*['"]@ks\/module-explorer/
    const stellen = readdirSync(wurzel, { recursive: true, encoding: 'utf-8' })
      .map((f) => f.replace(/\\/g, '/'))
      .filter((f) => /\.tsx?$/.test(f) && importiert.test(readFileSync(join(wurzel, f), 'utf-8')))
    expect(stellen).toEqual(['components/library/file-preview/archiv-stueck-personen.tsx'])
  })
})
