import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { appVerzeichnis } from '@/lib/app-verzeichnis'

// Befund 07.12.2026: In der Desktop-App lieferte /docs „Documentation not
// found“, weil die Routen unter process.cwd() suchten (Installationsordner).
describe('appVerzeichnis', () => {
  it('nimmt im Server-Betrieb den Arbeitsordner', () => {
    expect(appVerzeichnis({})).toBe(process.cwd())
  })

  it('nimmt in der Desktop-App den von Electron genannten App-Ordner', () => {
    expect(appVerzeichnis({ KS_APP_DIR: 'C:/Programme/KS/resources/app.asar' }))
      .toBe('C:/Programme/KS/resources/app.asar')
  })

  it('wirft, wenn KS_APP_DIR leer ist, statt still auszuweichen', () => {
    expect(() => appVerzeichnis({ KS_APP_DIR: '  ' })).toThrow(/KS_APP_DIR/)
  })

  it('Electron setzt KS_APP_DIR im paketierten Start', () => {
    const main = readFileSync(join(process.cwd(), 'electron', 'main.js'), 'utf-8')
    expect(main).toMatch(/process\.env\.KS_APP_DIR = appPath;/)
  })

  it('die Routen fuer Dateien aus public/ lesen nicht mehr unter process.cwd()', () => {
    const routen = [
      'src/app/docs/route.ts',
      'src/app/docs/[...path]/route.ts',
      'src/app/pdf.worker.mjs/route.ts',
    ]
    for (const r of routen) {
      const code = readFileSync(join(process.cwd(), r), 'utf-8')
      expect(code, r).not.toMatch(/process\.cwd\(\)/)
      expect(code, r).toMatch(/appVerzeichnis\(\)/)
    }
  })
})
