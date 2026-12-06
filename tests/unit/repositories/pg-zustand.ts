/**
 * Offene Test-Datenbank der Contract-Tests (Welle P1). Eigene Datei mit nur
 * Typ-Importen, damit der Mock von `@/lib/db/postgres` sie laden kann, ohne sich
 * selbst zu importieren.
 */
import type { DatenbankVerbindung } from '@/lib/db/postgres'

export const pgZustand: { verbindung: DatenbankVerbindung | null } = { verbindung: null }

/** Ersetzt `getDatenbank()` durch die offene Test-Datenbank; alles andere bleibt echt. */
export function postgresMitTestDatenbank<T extends object>(original: T): T {
  return {
    ...original,
    getDatenbank: async () => {
      if (!pgZustand.verbindung) throw new Error('Contract-Test: keine Test-Datenbank offen (KS_DB_MODE=postgres)')
      return pgZustand.verbindung
    },
  }
}
