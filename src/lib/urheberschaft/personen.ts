/**
 * @fileoverview „Hochgeladen von …“ und „Aufbereitet von …“ fuer Mitglieder.
 *
 * Nach aussen gehen nur Anzeigenamen, nie E-Mail-Adressen (Muster:
 * `mitglieder-fuer-begleitung.ts`). Fehlt eine Angabe, sagt das Ergebnis das;
 * es wird niemand eingesetzt.
 *
 * @module urheberschaft
 */

import 'server-only'
import { FileLogger } from '@/lib/debug/logger'
import { frontmatterDerTwins, type TwinFrontmatter } from '@/lib/freigabe/freigabe-twin'
import { clerkNamen } from '@/lib/library-access/mitglieder-fuer-begleitung'
import { getShadowTwinsBySourceIds } from '@/lib/repositories/shadow-twin-repo'
import type { StorageProvider } from '@/lib/storage/types'
import { urheberDerQuelle } from './bestimmen'
import { ERSTELLT_VON, leseUrheberFelder } from './felder'
import type { Person, StueckPersonen } from './person'

/** E-Mail zu dem, was die Oberflaeche zeigen darf. */
export function alsPerson(email: string | null, namen: ReadonlyMap<string, string>): Person {
  if (!email) return { stand: 'unbekannt' }
  const name = namen.get(email)
  return name ? { stand: 'bekannt', name } : { stand: 'ohne_name' }
}

/** Person des juengsten Twins; `generated_at` ist ISO, damit als Text vergleichbar. */
export function aufbereiterAus(twins: TwinFrontmatter[]): string | null {
  const zeit = (t: TwinFrontmatter): string => (typeof t.frontmatter.generated_at === 'string' ? t.frontmatter.generated_at : '')
  const juengster = [...twins].sort((a, b) => zeit(b).localeCompare(zeit(a)))[0]
  return juengster ? (leseUrheberFelder(juengster.frontmatter)[ERSTELLT_VON] ?? null) : null
}

export async function personenAmStueck(args: {
  libraryId: string
  sourceId: string
  /** Dateiname, falls bekannt; sonst nennt ihn der Twin. */
  name: string | null
  /** Nur fuer Markdown-Dateien gebraucht: Sie nennen ihre Person selbst. */
  holeProvider: () => Promise<StorageProvider>
}): Promise<StueckPersonen> {
  const { libraryId, sourceId } = args
  const doc = (await getShadowTwinsBySourceIds({ libraryId, sourceIds: [sourceId] })).get(sourceId)
  const twins = frontmatterDerTwins(doc)
  const quelle = { id: sourceId, name: args.name ?? doc?.sourceName ?? '' }
  let provider: StorageProvider | null = null
  if (/\.mdx?$/i.test(quelle.name)) {
    try {
      provider = await args.holeProvider()
    } catch (error) {
      FileLogger.warn('urheberschaft', 'Speicher nicht erreichbar — Person steht evtl. in der Datei', {
        libraryId, sourceId, fehler: error instanceof Error ? error.message : String(error),
      })
    }
  }
  const hochgeladen = await urheberDerQuelle({ libraryId, quelle, provider })
  const aufbereitet = aufbereiterAus(twins)
  const namen = await clerkNamen([...new Set([hochgeladen, aufbereitet].filter((e): e is string => e !== null))])
  return {
    hochgeladen: alsPerson(hochgeladen, namen),
    aufbereitet: twins.length === 0 ? { stand: 'noch_nicht' } : alsPerson(aufbereitet, namen),
  }
}
