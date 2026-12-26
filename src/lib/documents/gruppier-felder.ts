/**
 * @fileoverview Nach welchen Feldern darf die Galerie gruppieren?
 *
 * `groupBy` kommt aus der Adresse, und die Gruppennamen sind Feldwerte. Ohne
 * Pruefung lieferte `groupBy=user` jedem Besucher E-Mail-Adressen (Befund
 * Welle Z1). Erlaubt sind die Facetten der Library, das eingestellte
 * Gruppierungsfeld und Jahr/Kategorie; Personen-Felder nie, auch nicht, wenn
 * eine Library sie als Facette einstellt.
 */

import { URHEBER_FELDER, URHEBER_NACHGETRAGEN } from '@/lib/urheberschaft/felder'

const IMMER = ['year', 'category', 'handlungsfeld']
const NIE = new Set<string>(['user', ...URHEBER_FELDER, URHEBER_NACHGETRAGEN])

export function darfGruppieren(feld: string, facetten: ReadonlyArray<{ metaKey: string }>, eingestellt: unknown): boolean {
  if (NIE.has(feld)) return false
  return IMMER.includes(feld) || feld === eingestellt || facetten.some((f) => f.metaKey === feld)
}
