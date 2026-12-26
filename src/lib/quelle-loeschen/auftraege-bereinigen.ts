/**
 * @fileoverview Auftrags-Historie beim bewussten Loeschen: laufende Auftraege
 * verhindern das Loeschen, abgeschlossene verlieren die Inhalte der Quelle
 * (`external-jobs-inhalt.ts`). Gilt fuer alle Personen der Library.
 *
 * @module quelle-loeschen
 */
import 'server-only'
import { istAktiv } from '@/lib/repositories/external-jobs-inhalt'
import { entferneAuftragsInhalt, findeAuftraegeZuQuellen, type AuftragZurQuelle } from '@/lib/repositories/external-jobs-wartung-repo'

const STAPEL = 50

/**
 * Vor dem Loeschen: Ein wartender oder laufender Auftrag schriebe den Twin
 * danach neu. Wirft, bevor etwas geloescht ist.
 */
export async function verlangeKeineAktivenAuftraege(libraryId: string, sourceIds: string[]): Promise<void> {
  const aktive: AuftragZurQuelle[] = []
  for (let i = 0; i < sourceIds.length; i += STAPEL) {
    aktive.push(...(await findeAuftraegeZuQuellen(libraryId, sourceIds.slice(i, i + STAPEL))).filter((a) => istAktiv(a.status)))
  }
  if (aktive.length === 0) return
  const namen = [...new Set(aktive.map((a) => a.name ?? a.sourceId))]
  const liste = `${namen.slice(0, 3).map((n) => `„${n}“`).join(', ')}${namen.length > 3 ? ` und ${namen.length - 3} weitere` : ''}`
  throw new Error(`Für ${liste} wartet oder läuft noch eine Verarbeitung. Nichts gelöscht. Bitte abwarten oder den Auftrag abbrechen und dann erneut löschen.`)
}

/** Entfernt die Inhalte; liefert die Zahl der bereinigten Auftraege und je Auftrag, was nicht ging. */
export async function bereinigeAuftraege(auftraege: readonly AuftragZurQuelle[]): Promise<{ bereinigt: number; gescheitert: string[] }> {
  let bereinigt = 0
  const gescheitert: string[] = []
  for (const { jobId } of auftraege) {
    try {
      const ergebnis = await entferneAuftragsInhalt(jobId)
      if (ergebnis === 'entfernt') bereinigt += 1
      if (ergebnis === 'aktiv') gescheitert.push(`Auftrag ${jobId} läuft inzwischen; sein Text ist noch da`)
    } catch (error) {
      gescheitert.push(`Auftrag ${jobId}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return { bereinigt, gescheitert }
}
