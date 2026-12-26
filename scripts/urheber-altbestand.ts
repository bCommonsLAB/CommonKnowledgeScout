/**
 * @fileoverview Altbestand ohne `erstellt_von` dem Besitzer zuordnen
 * (ADR 0011 Punkt 5, Welle Z1). Regeln: `src/lib/urheberschaft/altbestand.ts`.
 *
 * Vorgabe ist der PROBELAUF: Er liest nur und nennt jedes Stueck. Geschrieben
 * wird nur mit `--apply`, und erst nach einer Sicherung unter `backups/`.
 * Wiederholbar: Was schon eine Person traegt, bleibt unveraendert.
 *
 * Aufruf (je Library einzeln):
 *   pnpm tsx scripts/urheber-altbestand.ts --libraryId=<id>            # Probelauf
 *   pnpm tsx scripts/urheber-altbestand.ts --libraryId=<id> --apply    # Sicherung + Schreiben
 *
 * Danach sind Twin-Dateien und Datenbank gleich; Inhalte aendern sich nicht.
 * Zurueck: Sicherung (Datenbank) und Versionsverlauf des Speichers (Dateien).
 */

import * as dotenv from 'dotenv'
dotenv.config()

import * as path from 'path'
import { normalizeEmail } from '@/lib/auth/user-email'
import { indexOrtFuer } from '@/lib/repositories/index-ort'
import { LibraryService } from '@/lib/services/library-service'
import { getServerProvider } from '@/lib/storage/server-provider'
import { schreibeSicherung } from '@/lib/storage-remap/backup'
import { trageAltbestandNach } from '@/lib/urheberschaft/altbestand'

async function main(): Promise<void> {
  const args = process.argv.slice(2)
  const unbekannt = args.filter((a) => a !== '--apply' && !a.startsWith('--libraryId='))
  if (unbekannt.length > 0) throw new Error(`Unbekannte Angabe: ${unbekannt.join(' ')}`)
  const libraryId = args.find((a) => a.startsWith('--libraryId='))?.slice('--libraryId='.length).trim()
  if (!libraryId) throw new Error('Aufruf: pnpm tsx scripts/urheber-altbestand.ts --libraryId=<id> [--apply]')
  const schreiben = args.includes('--apply')

  const service = LibraryService.getInstance()
  const email = await service.findOwnerEmailForLibraryId(libraryId)
  const owner = email ? normalizeEmail(email) : null
  if (!owner) throw new Error(`Besitzer der Library ${libraryId} nicht gefunden`)
  const library = await service.getLibrary(owner, libraryId)
  if (!library) throw new Error(`Library ${libraryId} nicht gefunden oder nicht aktiv`)
  const provider = await getServerProvider(owner, libraryId)
  console.log(`Library: ${library.label} (${libraryId}) — ${schreiben ? 'SCHREIBEN' : 'PROBELAUF, es wird nichts geschrieben'}`)

  if (schreiben) console.log(`Sicherung: ${await schreibeSicherung(library, path.join(process.cwd(), 'backups'))}`)
  const mitIndex = Boolean(library.config?.chat?.vectorStore?.collectionName?.trim())
  if (!mitIndex) console.log('Kein Suchindex eingerichtet — nur Twins.')
  const { schonDa, zeilen } = await trageAltbestandNach({ library, ort: mitIndex ? indexOrtFuer(library) : null, owner, provider, schreiben })

  for (const z of zeilen) console.log(`  ${z.stand.padEnd(13)} ${z.art.padEnd(5)} ${z.name}${z.grund ? ` — ${z.grund}` : ''}`)
  const zahl = (stand: string): number => zeilen.filter((z) => z.stand === stand).length
  console.log(`\nSchon mit Person: ${schonDa} | offen: ${zahl('offen')} | geschrieben: ${zahl('geschrieben')} | uebersprungen: ${zahl('uebersprungen')} | Fehler: ${zahl('fehler')}`)
  if (!schreiben) console.log('PROBELAUF — nichts geschrieben. Schreiben mit --apply.')
  if (zahl('fehler') > 0) process.exitCode = 1
}

main()
  .then(() => process.exit(process.exitCode ?? 0))
  .catch((error: unknown) => {
    console.error(`\nAbbruch: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  })
