/**
 * Wächter der Repo-Naht (Stufe 3, `library-lebenszyklus.plan.md` §11.4).
 *
 * Ziel der Naht: Jede Desktop-Domäne erreicht MongoDB nur über ein Repo unter
 * `src/lib/repositories/` (oder `src/lib/db/`). Nur dann passt in P1–P6 eine
 * zweite Umsetzung (Drizzle/PGlite) hinter dieselbe Schnittstelle.
 *
 * Der Test durchsucht `src/` nach drei Formen direkten Zugriffs:
 * 1. Import aus dem Treiber (`from 'mongodb'`, auch `import type`),
 * 2. Import von `mongodb-service` (statisch oder `await import(...)`),
 * 3. Import einer rohen Sammlung aus einem Repo (`get…Collection`, z. B.
 *    `getCollectionOnly`, `getVectorCollection`); Namens-Helfer wie
 *    `getCollectionNameForLibrary` (enthalten `Name`) sind erlaubt.
 *
 * Wer eine Ausnahme braucht, trägt sie unten mit Grund ein. Erledigte
 * Ausnahmen müssen raus — der zweite Test meldet Einträge, die nicht mehr
 * greifen.
 */

import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const REPO_ROOT = process.cwd()

/** Hier darf direkt auf MongoDB zugegriffen werden. */
const ERLAUBTE_ORTE = [/^src\/lib\/repositories\//, /^src\/lib\/db\//, /^src\/lib\/mongodb-service\.ts$/]

const REPO_AUSSERHALB = 'Repo ausserhalb von src/lib/repositories/'
const WARTUNG = 'Wartung/Diagnose, nur auf dem Server (Domaene "nein", §11)'

/** Ausdrückliche Ausnahmen: Pfad → Grund. */
const AUSNAHMEN: Record<string, string> = {
  // Repos, die (noch) neben dem Ordner liegen
  'src/lib/external-jobs-repository.ts': `${REPO_AUSSERHALB}; P4, Umzug mit der Drizzle-Umsetzung`,
  'src/lib/external-jobs/start-lock.ts': 'Filter-Typ fuer external-jobs-repository; zieht mit ihm um (P4)',
  'src/lib/wizard-session-repository.ts': `${REPO_AUSSERHALB}; P3, Umzug mit der Drizzle-Umsetzung`,
  'src/lib/event-job-repository.ts': `${REPO_AUSSERHALB}; Event-Domaene, kein Desktop`,
  'src/lib/session-repository.ts': `${REPO_AUSSERHALB}; Event-Domaene, kein Desktop`,
  // Server-Werkzeuge ohne Desktop-Bedarf
  'src/app/api/chat/[libraryId]/index-status-extended/route.ts': 'Atlas-Search-Diagnose; der Desktop braucht eine eigene (P6)',
  'src/app/api/db-test/route.ts': WARTUNG,
  'src/app/api/debug-libraries/route.ts': WARTUNG,
  'src/lib/admin/alle-libraries.ts': 'Verwaltung aller Libraries, nur Server-Admin',
  'src/lib/image/thumbnail-repair-service.ts': 'Reparatur der Vorschaubilder in Azure, nur Server',
  'src/lib/integration-tests/validators.ts': 'Integrationstests gegen den Server',
  'src/lib/library-verification/document-source.ts': 'Pruefläufe (library_verifications), nur Server',
  'src/lib/public/public-library-owner.ts': 'oeffentliche Stimmen auf der Server-Startseite',
  'src/lib/speicher/library-aufschluesseln.ts': 'Speichermessung der Mongo-Sammlungen, nur Server',
  'src/lib/speicher/sammlungen-lesen.ts': 'Speichermessung der Mongo-Sammlungen, nur Server',
  'src/lib/storage-remap/backup.ts': `${WARTUNG}: storage-remap`,
  'src/lib/storage-remap/remap-index.ts': `${WARTUNG}: storage-remap`,
  'src/lib/storage-remap/remap-twins.ts': `${WARTUNG}: storage-remap`,
  'src/lib/storage-remap/remap-user.ts': `${WARTUNG}: storage-remap`,
  // Später
  'src/lib/library/instanzdaten-format.ts': 'Instanzdaten-Export (BSON); Desktop-Fassung kommt spaeter (Owner 06.12.2026)',
  'src/lib/library/instanzdaten-import.ts': 'Instanzdaten-Import; Desktop-Fassung kommt spaeter (Owner 06.12.2026)',
}

const MUSTER: Array<{ name: string; re: RegExp }> = [
  { name: "Import aus 'mongodb'", re: /(?:from\s*|import\(\s*)['"]mongodb['"]/ },
  { name: 'Import von mongodb-service', re: /(?:from\s*|import\(\s*)['"][^'"]*mongodb-service['"]/ },
  {
    name: 'rohe Sammlung aus einem Repo',
    re: /\{[^}]*\bget(?!\w*Name)\w*Collection\w*[^}]*\}\s*(?:from\s*|=\s*await\s+import\(\s*)['"][^'"]*(?:repositories|db)\/[^'"]+['"]/,
  },
]

function quelldateien(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) quelldateien(full, acc)
    else if (/\.tsx?$/.test(entry)) acc.push(full)
  }
  return acc
}

/** Datei → gefundene Muster, für alle Dateien außerhalb der erlaubten Orte. */
function treffer(): Map<string, string[]> {
  const ergebnis = new Map<string, string[]>()
  for (const file of quelldateien(join(REPO_ROOT, 'src'))) {
    const pfad = relative(REPO_ROOT, file).replace(/\\/g, '/')
    if (ERLAUBTE_ORTE.some((re) => re.test(pfad))) continue
    const inhalt = readFileSync(file, 'utf-8')
    const namen = MUSTER.filter((m) => m.re.test(inhalt)).map((m) => m.name)
    if (namen.length > 0) ergebnis.set(pfad, namen)
  }
  return ergebnis
}

describe('Repo-Naht: kein direkter Mongo-Zugriff ausserhalb der Repos', () => {
  const gefunden = treffer()

  it('nur Dateien der Ausnahmeliste greifen direkt auf MongoDB zu', () => {
    const neu = [...gefunden.entries()]
      .filter(([pfad]) => !(pfad in AUSNAHMEN))
      .map(([pfad, namen]) => `${pfad} (${namen.join(', ')})`)
    expect(
      neu,
      'Direkter Mongo-Zugriff ausserhalb von src/lib/repositories/ — Abfrage in ein Repo legen ' +
        '(docs/architecture/mongodb-repository-pattern.md) oder mit Grund in AUSNAHMEN eintragen:\n' +
        neu.join('\n'),
    ).toEqual([])
  })

  it('jede Ausnahme gibt es noch und sie wird noch gebraucht', () => {
    const veraltet = Object.keys(AUSNAHMEN).filter((pfad) => !existsSync(join(REPO_ROOT, pfad)) || !gefunden.has(pfad))
    expect(veraltet, `Ausnahme ohne Treffer — aus AUSNAHMEN streichen:\n${veraltet.join('\n')}`).toEqual([])
  })

  it('die Muster erkennen die verbotenen Formen', () => {
    const proben = [
      "import type { Document } from 'mongodb'",
      "import { getCollection } from '@/lib/mongodb-service'",
      "const { getCollection } = await import('@/lib/mongodb-service')",
      "import { getCollectionNameForLibrary, getCollectionOnly } from '@/lib/repositories/vector-repo'",
      "const { getCollectionOnly } = await import('@/lib/repositories/vector-repo')",
    ]
    for (const probe of proben) {
      expect(MUSTER.some((m) => m.re.test(probe)), probe).toBe(true)
    }
    const erlaubt = [
      "import { getCollectionNameForLibrary, findDocs } from '@/lib/repositories/vector-repo'",
      "import { getVectorCollectionName } from '@/lib/repositories/vector-repo'",
    ]
    for (const probe of erlaubt) {
      expect(MUSTER.some((m) => m.re.test(probe)), probe).toBe(false)
    }
  })
})
