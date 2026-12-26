/**
 * @fileoverview Nach welchen Feldern darf die Galerie gruppieren?
 *
 * `groupBy` kommt aus der Adresse, und die Gruppennamen sind Feldwerte. Ohne
 * Pruefung lieferte `groupBy=user` jedem Besucher E-Mail-Adressen (Befund
 * Welle Z1). Erlaubt sind die Facetten der Library, das eingestellte
 * Gruppierungsfeld und Jahr/Kategorie; Personen-Felder nie, auch nicht, wenn
 * eine Library sie als Facette einstellt.
 */

import { istPersonenFeld } from '@/lib/urheberschaft/besucher-sicht'

const IMMER = ['year', 'category', 'handlungsfeld']

export function darfGruppieren(feld: string, facetten: ReadonlyArray<{ metaKey: string }>, eingestellt: unknown): boolean {
  if (istPersonenFeld(feld)) return false
  return IMMER.includes(feld) || feld === eingestellt || facetten.some((f) => f.metaKey === feld)
}
