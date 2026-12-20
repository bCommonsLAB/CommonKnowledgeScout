// @vitest-environment node
/**
 * Riegel (Welle Q2): Jede Datei, die in den Web-Speicher laedt, steht hier mit
 * ihrer Begruendung. Kommt eine neue Upload-Stelle dazu, schlaegt der Test an —
 * dann entscheiden: an `src/lib/originale/ablage-entscheidung.ts` binden oder
 * begruendet ausnehmen. Vorbild: Riegel-Tests der Werkzeug-Rechte.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'fs'
import path from 'path'

const WURZEL = path.resolve(__dirname, '../../..')
const UPLOAD = /\.(uploadBinaryFragment|uploadImage|upload[A-Za-z]*ToScope[A-Za-z]*|bildAnWebInstanzLaden)\(/

type Art =
  | { art: 'entscheidung'; bindung: RegExp }
  | { art: 'ueber'; stelle: string }
  | { art: 'ausgenommen'; grund: string }

const STELLEN: Record<string, Art> = {
  'src/lib/chat/ingestion-service.ts': { art: 'entscheidung', bindung: /from '@\/lib\/ingestion\/originale-im-ingest'/ },
  'src/lib/creation/composite-media-files.ts': { art: 'entscheidung', bindung: /from '@\/lib\/originale\/originale-der-quelle'/ },
  'src/lib/ingestion/image-processor.ts': { art: 'ueber', stelle: 'src/lib/shadow-twin/shadow-twin-mongo-writer.ts' },
  'src/lib/shadow-twin/shadow-twin-direct-upload.ts': { art: 'ueber', stelle: 'src/lib/shadow-twin/shadow-twin-mongo-writer.ts' },
  'src/lib/shadow-twin/store/shadow-twin-service.ts': { art: 'ausgenommen', grund: 'zentrale Schranke der Freigabe; Cover und Bilder folgen der Freigabe (O-Q2), Originale entscheiden die Aufrufer' },
  'src/lib/ingestion/interne-medien.ts': { art: 'ausgenommen', grund: 'nur einzeln freigegebene Bilder einer internen Datei (E16/F3)' },
  'src/lib/geraete/fern-medien-bild.ts': { art: 'ausgenommen', grund: 'Bilder vom Geraet an die Web-Instanz; Bilder folgen der Freigabe' },
  'src/app/api/creation/upload-image/route.ts': { art: 'ausgenommen', grund: 'Bild, das eine Person im Wizard selbst hochlaedt' },
  'src/app/api/library/[libraryId]/shadow-twins/upload-binary/route.ts': { art: 'ausgenommen', grund: 'Hand-Upload im Medien-Reiter (bewusste Handlung)' },
  'src/app/api/library/[libraryId]/shadow-twins/upload-media/route.ts': { art: 'ausgenommen', grund: 'Hand-Upload von Cover und Medien (bewusste Handlung)' },
  'src/lib/image/thumbnail-repair-service.ts': { art: 'ausgenommen', grund: 'repariert Vorschaubilder vorhandener Cover' },
  'src/lib/shadow-twin/reconstruct-from-storage.ts': { art: 'ausgenommen', grund: 'baut vorhandene Fragmente aus dem Speicher wieder auf (Bestand)' },
  'src/lib/shadow-twin/shadow-twin-migration-writer.ts': { art: 'ausgenommen', grund: 'einmalige Migration des Bestands' },
  'src/lib/submissions/promotion-assets.ts': { art: 'ausgenommen', grund: 'Medien einer Einreichung aus dem Wizard (ADR 0004)' },
}

function dateien(ordner: string): string[] {
  const aus: string[] = []
  for (const name of readdirSync(ordner)) {
    const voll = path.join(ordner, name)
    if (statSync(voll).isDirectory()) {
      if (name !== 'node_modules' && !name.startsWith('.')) aus.push(...dateien(voll))
    } else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) {
      aus.push(voll)
    }
  }
  return aus
}

describe('Upload-Stellen in den Web-Speicher (Welle Q2)', () => {
  const gefunden = [...dateien(path.join(WURZEL, 'src')), ...dateien(path.join(WURZEL, 'packages'))]
    .filter((d) => UPLOAD.test(readFileSync(d, 'utf8')))
    .map((d) => path.relative(WURZEL, d).split(path.sep).join('/'))
    .sort()

  it('jede Upload-Stelle ist erfasst — eine neue an die Entscheidung binden oder begruendet ausnehmen', () => {
    expect(gefunden).toEqual(Object.keys(STELLEN).sort())
  })

  it('gebundene Stellen fragen die Entscheidung', () => {
    for (const [datei, art] of Object.entries(STELLEN)) {
      if (art.art === 'entscheidung') expect(readFileSync(path.join(WURZEL, datei), 'utf8'), datei).toMatch(art.bindung)
      if (art.art === 'ueber') expect(readFileSync(path.join(WURZEL, art.stelle), 'utf8'), datei).toMatch(/darfSeitenbilderInWebSpeicher/)
    }
  })
})
