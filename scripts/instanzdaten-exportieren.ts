/**
 * @fileoverview Instanz-Sicherung einer Library in eine lokale Datei schreiben (ADR 0015, UC14, E16).
 *
 * @description
 * Duenner Aufrufer von `@/lib/library/instanzdaten-export` — derselbe Kern wie
 * das MCP-Werkzeug `instanzdaten_exportieren`, aber ohne Groessengrenze: Die
 * Zeilen gehen als Strom in die Datei. Gedacht fuer grosse Libraries und fuer
 * den Wechsel der Instanz.
 *
 * Sicherheit:
 * - Liest nur aus der Datenbank; schreibt nur die genannte Datei.
 * - `--out` ist Pflicht und darf nicht bestehen (nichts wird ueberschrieben).
 * - Die Datei traegt Mail-Adressen, Fragen und Gespraeche — nicht in einen
 *   geteilten Ordner legen, wenn das nicht gewollt ist.
 * - DB = `MONGODB_DATABASE_NAME`. MONGODB_URI wird nie geloggt.
 *
 * @usage
 *   pnpm tsx scripts/instanzdaten-exportieren.ts --email=<owner> --libraryId=<id> --out=<datei.jsonl> --bereiche=mitglieder,sterne
 *   pnpm tsx scripts/instanzdaten-exportieren.ts --email=<owner> --libraryId=<id> --out=<datei.jsonl> --bereiche=alle
 *   ... --ohne-quellen-pfade   # ohne Speicherzugriff; Sterne/Kommentare sind dann nicht uebertragbar
 */

import * as dotenv from 'dotenv'
dotenv.config()

import { createWriteStream, existsSync } from 'node:fs'
import { once } from 'node:events'
import { exportiereInstanzdaten } from '@/lib/library/instanzdaten-export'
import { INSTANZ_BEREICHE } from '@/lib/library/instanzdaten-format'
import { isLibraryOwner } from '@/lib/repositories/library-members-repo'
import { LibraryService } from '@/lib/services/library-service'
import { getServerProvider } from '@/lib/storage/server-provider'

function arg(key: string): string | undefined {
  const found = process.argv.slice(2).find((a) => a.startsWith(`--${key}=`))
  return found ? found.split('=').slice(1).join('=') : undefined
}

async function main(): Promise<void> {
  const email = arg('email')
  const libraryId = arg('libraryId')
  const out = arg('out')
  const genannt = arg('bereiche')
  const ohneQuellenPfade = process.argv.slice(2).includes('--ohne-quellen-pfade')
  if (!email || !libraryId || !out || !genannt) {
    console.error(`Fehlt: --email=<owner> --libraryId=<id> --out=<datei.jsonl> --bereiche=<${INSTANZ_BEREICHE.join(',')}|alle>`)
    process.exit(2)
  }
  if (existsSync(out)) {
    console.error(`Datei besteht bereits: ${out} — nichts wird ueberschrieben.`)
    process.exit(2)
  }
  const library = await LibraryService.getInstance().getLibrary(email, libraryId)
  if (!library) {
    console.error(`Library nicht gefunden: ${libraryId}`)
    process.exit(2)
  }
  if (!(await isLibraryOwner(libraryId, email))) {
    console.error('Nur der Owner der Library darf ihre Instanzdaten exportieren.')
    process.exit(2)
  }
  const bereiche = genannt === 'alle' ? [...INSTANZ_BEREICHE] : genannt.split(',').map((b) => b.trim())
  const provider = ohneQuellenPfade ? null : await getServerProvider(email, libraryId)
  if (!ohneQuellenPfade && !provider) {
    console.error('Storage-Provider nicht verfuegbar — Speicher verbinden oder --ohne-quellen-pfade setzen.')
    process.exit(2)
  }

  const strom = createWriteStream(out, { encoding: 'utf8', flags: 'wx' })
  const ergebnis = await exportiereInstanzdaten({
    library: { id: library.id, label: library.label }, bereiche, ohneQuellenPfade,
    pfadZu: provider ? (fileId) => provider.getPathById(fileId) : undefined,
    // Rueckstau beachten: erst weiterschreiben, wenn der Strom wieder aufnimmt.
    schreibe: async (zeile) => { if (!strom.write(zeile)) await once(strom, 'drain') },
  })
  strom.end()
  await once(strom, 'finish')
  console.log(`Geschrieben: ${out}`)
  console.log(`  Bereiche: ${ergebnis.bereiche.join(', ')}`)
  console.log(`  Zeilen: ${JSON.stringify(ergebnis.zeilen)}`)
  if (ergebnis.quellenOhnePfad > 0) console.log(`  ${ergebnis.quellenOhnePfad} Quelle(n) ohne aufloesbaren Pfad (Grund steht in der Datei)`)
  if (ergebnis.personenbezogen) console.log('  Die Datei traegt personenbezogene Daten — nur dort ablegen, wo das gewollt ist.')
  process.exit(0)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
