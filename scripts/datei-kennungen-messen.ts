/**
 * @fileoverview Messwerkzeug Z2: Datei-Kennungen eines Ordners festhalten.
 *
 * @description
 * Geht einen Ordner ab und schreibt je Datei und Ordner die Kennung, wie sie der
 * `FileSystemProvider` vergibt, samt Bestandteilen (Groesse, Zeiten, Inode, Hash
 * der ersten 4 KB). Pfade stehen nur als Hash in der Ausgabe, keine Namen.
 * Liest nur; geschrieben wird allein die Ausgabedatei.
 *
 * @usage
 *   pnpm tsx scripts/datei-kennungen-messen.ts --ordner=<pfad> --ausgabe=<datei.json> [--max=5000] [--label=<text>] [--ueberschreiben]
 */

import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import { messeOrdner } from './lib/datei-kennungen/messen'

function arg(key: string): string | undefined {
  const gefunden = process.argv.slice(2).find((a) => a.startsWith(`--${key}=`))
  return gefunden ? gefunden.split('=').slice(1).join('=') : undefined
}

function abbruch(text: string): never {
  console.error(`FEHLER: ${text}`)
  process.exit(2)
}

async function main(): Promise<void> {
  const ordner = arg('ordner')
  const ausgabe = arg('ausgabe')
  if (!ordner || !ausgabe) abbruch('--ordner=<pfad> und --ausgabe=<datei.json> sind Pflicht.')
  const maxText = arg('max') ?? '5000'
  const max = Number(maxText)
  if (!Number.isInteger(max) || max < 1) abbruch(`--max muss eine ganze Zahl ab 1 sein, war "${maxText}".`)

  const wurzel = path.resolve(ordner)
  const ziel = path.resolve(ausgabe)
  const stat = await fs.stat(wurzel).catch(() => null)
  if (!stat?.isDirectory()) abbruch(`Ordner nicht gefunden oder kein Ordner: ${wurzel}`)
  // Eine Ausgabedatei im gemessenen Ordner wuerde die Messung selbst veraendern.
  if (ziel.toLowerCase().startsWith(wurzel.toLowerCase() + path.sep)) abbruch('Die Ausgabedatei darf nicht im gemessenen Ordner liegen.')
  if (!process.argv.includes('--ueberschreiben') && (await fs.stat(ziel).catch(() => null))) {
    abbruch(`Ausgabedatei gibt es schon: ${ziel} (mit --ueberschreiben ersetzen).`)
  }

  const messung = await messeOrdner({ wurzel, maxDateien: max, label: arg('label') ?? path.basename(ziel, '.json') })
  await fs.writeFile(ziel, JSON.stringify(messung, null, 2), 'utf8')

  const dateien = messung.eintraege.filter((e) => e.art === 'datei').length
  console.log(`Gemessen: ${dateien} Dateien, ${messung.eintraege.length - dateien} Ordner, ${messung.fehler.length} Fehler`)
  if (messung.abgeschnitten) console.log(`ACHTUNG: Obergrenze von ${max} Dateien erreicht — die Messung ist unvollstaendig (mit hoeherem --max wiederholen).`)
  for (const f of messung.fehler.slice(0, 5)) console.log(`  Fehler: ${f.pfadHash.slice(0, 8)}${f.endung} — ${f.grund}`)
  console.log(`Ausgabe: ${ziel}`)
}

main().catch((e: unknown) => {
  console.error(e)
  process.exit(1)
})
