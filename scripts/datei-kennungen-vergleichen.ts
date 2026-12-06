/**
 * @fileoverview Messwerkzeug Z2: zwei Kennungs-Messungen vergleichen.
 *
 * @description
 * Liest zwei Ausgabedateien von `datei-kennungen-messen.ts` und meldet, wie viele
 * Dateien gleich sind, wie viele eine andere Kennung haben (je abweichendem
 * Bestandteil mit bis zu fuenf Beispielen), was auf einer Seite fehlt und welche
 * Fehler auftraten. Liest nur.
 *
 * @usage
 *   pnpm tsx scripts/datei-kennungen-vergleichen.ts --links=<a.json> --rechts=<b.json>
 */

import * as fs from 'node:fs/promises'
import { formatiereVergleich } from './lib/datei-kennungen/bericht'
import { liesMessDatei } from './lib/datei-kennungen/lesen'
import { vergleiche } from './lib/datei-kennungen/vergleichen'

function arg(key: string): string | undefined {
  const gefunden = process.argv.slice(2).find((a) => a.startsWith(`--${key}=`))
  return gefunden ? gefunden.split('=').slice(1).join('=') : undefined
}

async function main(): Promise<void> {
  const links = arg('links')
  const rechts = arg('rechts')
  if (!links || !rechts) {
    console.error('FEHLER: --links=<a.json> und --rechts=<b.json> sind Pflicht.')
    process.exit(2)
  }
  const a = liesMessDatei(await fs.readFile(links, 'utf8'), links)
  const b = liesMessDatei(await fs.readFile(rechts, 'utf8'), rechts)
  console.log(formatiereVergleich(vergleiche(a, b), `${a.label} (${a.plattform}, ${a.gemessenAm})`, `${b.label} (${b.plattform}, ${b.gemessenAm})`))
}

main().catch((e: unknown) => {
  console.error(`FEHLER: ${e instanceof Error ? e.message : String(e)}`)
  process.exit(2)
})
