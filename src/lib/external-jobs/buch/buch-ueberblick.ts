/**
 * @fileoverview Überblicksebene eines Buchs aus seiner echten Gliederung wählen.
 *
 * @description
 * Owner 12.12.2026: Die volle Gliederung (Commoning-Buch: 72 Einträge auf drei
 * Ebenen) überlastet den ersten Eindruck; ein Überblick mit etwa 7, höchstens
 * 12 Einträgen passt „in ein Hirn". Gruppen werden nicht erfunden — der
 * Überblick ist eine Schnittebene der Gliederung aus dem Inhaltsverzeichnis:
 *
 * - Front der Tiefe d: Einträge mit Ebene ≤ d, die keinen Nachfahren
 *   mit Ebene ≤ d haben (ein Vorwort ohne Unterkapitel steht in jeder Front,
 *   ein Kapitel mit Beiträgen nur bis zu deren Ebene).
 * - Start bei der obersten Ebene. Hat die Front höchstens 3 Einträge (nur
 *   „Teil I / Teil II"), geht es eine Ebene tiefer, solange die tiefere Front
 *   höchstens 12 hat.
 * - Mehr als 12 schon oben: es bleibt bei der obersten Ebene, mit Befund.
 * - Gewählt wird unter den Einträgen der Gliederung (buch-inhalt.ts): Reine
 *   Listen (Register, Literatur) stehen dort nicht mehr und damit auch nicht
 *   im Überblick. Eine Danksagung mit Text steht in beiden.
 *
 * Die volle Gliederung bleibt in `chapters`; die Einträge tragen `overview`.
 *
 * @module external-jobs/buch
 */

import type { GeruestEintrag } from './buch-geruest'

export const UEBERBLICK_HOECHSTENS = 12
/** Bis zu dieser Zahl ist eine Front zu grob (nur Teile), dann eine Ebene tiefer. */
export const UEBERBLICK_ZU_GROB_BIS = 3

export type UeberblickKnoten = Pick<GeruestEintrag, 'order' | 'level'>

export interface Ueberblick {
  /** order der Einträge, die zum Überblick gehören. */
  orders: Set<number>
  tiefe: number
  befund: string | null
}

/** Kleinste Ebene unter den Nachfahren je Eintrag (Infinity: keine Nachfahren). */
function nachfahrenEbenen(eintraege: UeberblickKnoten[]): number[] {
  return eintraege.map((e, i) => {
    let min = Infinity
    for (let j = i + 1; j < eintraege.length && eintraege[j].level > e.level; j++) min = Math.min(min, eintraege[j].level)
    return min
  })
}

function front(eintraege: UeberblickKnoten[], nachfahren: number[], tiefe: number): UeberblickKnoten[] {
  return eintraege.filter((e, i) => e.level <= tiefe && nachfahren[i] > tiefe)
}

export function waehleUeberblick(eintraege: UeberblickKnoten[]): Ueberblick {
  if (eintraege.length === 0) return { orders: new Set(), tiefe: 0, befund: 'Kein Eintrag mit Inhalt für den Überblick.' }
  const nachfahren = nachfahrenEbenen(eintraege)
  const unterste = Math.max(...eintraege.map((e) => e.level))
  let tiefe = Math.min(...eintraege.map((e) => e.level))
  let auswahl = front(eintraege, nachfahren, tiefe)
  while (auswahl.length <= UEBERBLICK_ZU_GROB_BIS && tiefe < unterste) {
    const tiefer = front(eintraege, nachfahren, tiefe + 1)
    if (tiefer.length > UEBERBLICK_HOECHSTENS) break
    tiefe += 1
    auswahl = tiefer
  }
  const befund = auswahl.length > UEBERBLICK_HOECHSTENS
    ? `Überblick hat ${auswahl.length} Einträge (mehr als ${UEBERBLICK_HOECHSTENS}); die Gliederung kennt keine gröbere Ebene.`
    : null
  return { orders: new Set(auswahl.map((e) => e.order)), tiefe, befund }
}
