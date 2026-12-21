/**
 * Prueft (nur lesend), ob eine Library-ID in mehr als einem Konto steht.
 *
 * Hintergrund: Bis 20.12.2026 speicherte `migrateLibraryConfig` eine noch nicht
 * migrierte Library unter der E-Mail der Person, die sie gerade oeffnete. Die
 * Person galt danach als Owner. Dieses Skript findet solche Kopien. Es aendert
 * und loescht NICHTS; ob eine Kopie entfernt wird, entscheidet der Owner.
 *
 * Usage:
 *   pnpm tsx scripts/libraries-in-mehreren-konten.ts
 */

import { connectToDatabase } from '../src/lib/mongodb-service'

const COLLECTION = process.env.MONGODB_COLLECTION_NAME ?? 'libraries'

interface KontoDoc {
  email?: string
  libraries?: Array<{ id?: string; label?: string }>
}

async function main(): Promise<void> {
  const db = await connectToDatabase()
  const konten = await db.collection<KontoDoc>(COLLECTION).find({}).toArray()
  const jeLibrary = new Map<string, Array<{ email: string; label: string }>>()

  for (const konto of konten) {
    for (const lib of konto.libraries ?? []) {
      if (!lib.id) {
        console.warn(`Library ohne ID im Konto ${konto.email ?? '(ohne E-Mail)'}: "${lib.label ?? ''}"`)
        continue
      }
      const liste = jeLibrary.get(lib.id) ?? []
      liste.push({ email: konto.email ?? '(ohne E-Mail)', label: lib.label ?? '' })
      jeLibrary.set(lib.id, liste)
    }
  }

  const mehrfach = [...jeLibrary.entries()].filter(([, liste]) => liste.length > 1)
  console.log(`${konten.length} Konten, ${jeLibrary.size} Library-IDs, ${mehrfach.length} in mehr als einem Konto.`)
  for (const [id, liste] of mehrfach) {
    console.log(`\nLibrary ${id}`)
    for (const eintrag of liste) console.log(`  • ${eintrag.email}   label="${eintrag.label}"`)
  }
  process.exit(mehrfach.length > 0 ? 2 : 0)
}

main().catch((error) => {
  console.error('Fehler:', error)
  process.exit(1)
})
