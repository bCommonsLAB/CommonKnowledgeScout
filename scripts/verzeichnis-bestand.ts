/**
 * @fileoverview Bestand ins Library-Verzeichnis schreiben (ADR 0015, Stufe 1).
 *
 * @description
 * Duenner Aufrufer von `@/lib/library/verzeichnis-bestand` — derselbe Code wie
 * die MCP-Werkzeuge `verzeichnis_pruefen` / `verzeichnis_schreiben`. Gedacht
 * fuer den einmaligen Lauf ueber bestehende Libraries, ohne Zeitlimit eines
 * Clients:
 *   1. Vorlagen aus der Datenbank nach `templates/` (nur eindeutige Richtung)
 *   2. Twins aus der Datenbank neben die Quellen (Sync-Engine, Preset export),
 *      danach der Abschluss (frischer check-Lauf, Schalter erst bei sauberem Ergebnis)
 *   3. `.knowledgescout/library.json`
 *
 * Sicherheit:
 * - VORGABE = PRUEFEN (liest nur). Geschrieben wird nur mit `--apply`.
 * - `--apply` braucht `--libraryId` ODER ausdruecklich `--alle`.
 * - Nichts wird geloescht; was nicht eindeutig ist, steht als uebersprungen im Ergebnis.
 * - DB = `MONGODB_DATABASE_NAME`. MONGODB_URI wird nie geloggt.
 *
 * @usage
 *   pnpm tsx scripts/verzeichnis-bestand.ts --email=<owner>                          # Stand aller Libraries
 *   pnpm tsx scripts/verzeichnis-bestand.ts --email=<owner> --libraryId=<id> --twins # dazu Twin-Check (teuer)
 *   pnpm tsx scripts/verzeichnis-bestand.ts --email=<owner> --libraryId=<id> --apply # schreibt
 *   pnpm tsx scripts/verzeichnis-bestand.ts --email=<owner> --alle --apply           # schreibt fuer alle
 */

import * as dotenv from 'dotenv'
dotenv.config()

import { pruefeVerzeichnis, schreibeVerzeichnis, type VerzeichnisStand } from '@/lib/library/verzeichnis-bestand'
import { LibraryService } from '@/lib/services/library-service'

function arg(key: string): string | undefined {
  const found = process.argv.slice(2).find((a) => a.startsWith(`--${key}=`))
  return found ? found.split('=').slice(1).join('=') : undefined
}
function flag(key: string): boolean {
  return process.argv.slice(2).includes(`--${key}`)
}

function zeigeStand(stand: VerzeichnisStand): void {
  const datei = stand.libraryDatei
  const zusatz = datei.stand === 'veraltet' ? ` (${datei.abweichend.join(', ')})` : datei.stand === 'unlesbar' ? ` (${datei.grund})` : ''
  console.log(`  Library-Datei: ${datei.stand}${zusatz}`)
  console.log(`  Vorlagen: ${stand.vorlagen.zeilen.length}, abweichend ${stand.vorlagen.abweichend}, Wizard-Ablaeufe nur in der Datenbank ${stand.vorlagen.flowEntitaetenOhneDatei}`)
  for (const zeile of stand.vorlagen.zeilen.filter((z) => z.stand !== 'gleich')) {
    console.log(`    - ${zeile.name}: ${zeile.stand}${zeile.dateiFehler ? ` (${zeile.dateiFehler})` : ''}`)
  }
  const pruefung = stand.twins.pruefung
  console.log(`  Twins: Export ${stand.twins.exportOffen ? 'OFFEN' : 'nicht offen'}${pruefung ? `, ${pruefung.offeneOperationen} Operation(en) offen, ${pruefung.fehler} Fehler, ${pruefung.quellen} Quellen` : ''}`)
  console.log(`  => ${stand.vollstaendig ? 'vollstaendig' : 'NICHT vollstaendig'}`)
}

async function main(): Promise<void> {
  const email = arg('email')
  const libraryId = arg('libraryId')
  const apply = flag('apply')
  if (!email) {
    console.error('Fehlt: --email=<owner> ist erforderlich.')
    process.exit(2)
  }
  if (apply && !libraryId && !flag('alle')) {
    console.error('--apply braucht --libraryId=<id> oder ausdruecklich --alle.')
    process.exit(2)
  }
  if (libraryId && flag('alle')) {
    console.error('Entweder --libraryId=<id> ODER --alle.')
    process.exit(2)
  }

  const eigene = await LibraryService.getInstance().getUserLibraries(email)
  const ziele = libraryId ? eigene.filter((l) => l.id === libraryId) : eigene
  if (libraryId && ziele.length === 0) {
    console.error(`Library nicht gefunden: ${libraryId}`)
    process.exit(2)
  }
  console.log(`\nLibrary-Verzeichnis ${apply ? 'SCHREIBEN' : 'PRUEFEN (liest nur)'} | ${ziele.length} Library(s)\n`)

  let fehler = 0
  let unvollstaendig = 0
  for (const library of ziele) {
    const ziel = { libraryId: library.id, userEmail: email }
    console.log(`# ${library.label} (${library.id})`)
    try {
      if (apply) {
        const ergebnis = await schreibeVerzeichnis({ ...ziel, vorlagen: 'exportieren', twins: 'exportieren', libraryDatei: true })
        for (const zeile of ergebnis.vorlagen?.zeilen ?? []) {
          if (zeile.aktion !== 'unveraendert') console.log(`  Vorlage ${zeile.name}: ${zeile.aktion}${zeile.grund ? ` — ${zeile.grund}` : ''}`)
        }
        if (ergebnis.twins?.schritt === 'exportieren') {
          const { lauf } = ergebnis.twins
          console.log(`  Twins: ausgefuehrt ${JSON.stringify(lauf.ausgefuehrt)}, fehlgeschlagen ${JSON.stringify(lauf.fehlgeschlagen)}, Fehler ${lauf.fehler}`)
          if (lauf.abschluss && !lauf.abschluss.abgeschlossen) console.log(`  Twins: NICHT abgeschlossen — ${lauf.abschluss.grund}`)
        }
        console.log(`  Library-Datei: ${ergebnis.libraryDatei?.aktion ?? 'nicht geschrieben'}`)
      }
      // Nach dem Schreiben steht der Twin-Stand aus dem Abschluss fest; im Prueflauf nur auf Wunsch (teuer).
      const stand = await pruefeVerzeichnis({ ...ziel, twinsPruefen: !apply && flag('twins') })
      zeigeStand(stand)
      if (!stand.vollstaendig) unvollstaendig += 1
    } catch (error) {
      fehler += 1
      console.error(`  FEHLER: ${error instanceof Error ? error.message : String(error)}`)
    }
    console.log('')
  }
  console.log(`Fertig: ${ziele.length} Library(s), ${unvollstaendig} nicht vollstaendig, ${fehler} mit Fehler.`)
  process.exit(fehler > 0 ? 1 : 0)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
