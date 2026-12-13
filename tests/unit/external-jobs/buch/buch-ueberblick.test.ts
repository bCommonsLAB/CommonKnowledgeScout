/**
 * Überblicksebene (Owner 12.12.2026): Schnittebene der echten Gliederung,
 * Ziel etwa 7, höchstens 12 Einträge. Gewählt wird unter den Einträgen der
 * Gliederung — reine Listen (Register) stehen dort nicht mehr (13.12.2026).
 */
import { describe, expect, it } from 'vitest'
import { waehleUeberblick, type UeberblickKnoten } from '@/lib/external-jobs/buch/buch-ueberblick'

let n = 0
const k = (level: number): UeberblickKnoten => ({ order: ++n, level })
const titelAus = (liste: UeberblickKnoten[], orders: Set<number>) => liste.filter((e) => orders.has(e.order)).map((e) => e.order)

describe('waehleUeberblick', () => {
  it('Sammelband wie im Prüffall: oberste Ebene (8 von 70, Register steht nicht in der Gliederung)', () => {
    n = 0
    const liste: UeberblickKnoten[] = [
      k(1), k(1), // Vorwort, Ouvertüre
      k(1), ...Array.from({ length: 5 }, () => k(2)), // Kapitel I mit Beiträgen
      k(1), // Intermezzo I
      k(1), ...Array.from({ length: 10 }, () => [k(2), k(3), k(3), k(3), k(3)]).flat(), // Kapitel II: Blöcke mit Beiträgen
      k(1), k(1), ...Array.from({ length: 7 }, () => k(2)), // Intermezzo II, Kapitel III
      k(1), // Finale
    ]
    const u = waehleUeberblick(liste)
    expect(u.tiefe).toBe(1)
    expect(u.orders.size).toBe(8)
    expect(u.befund).toBeNull()
  })

  it('leere Gliederung: kein Überblick, mit Befund', () => {
    expect(waehleUeberblick([])).toMatchObject({ tiefe: 0, befund: 'Kein Eintrag mit Inhalt für den Überblick.' })
  })

  it('nur zwei Teile oben: eine Ebene tiefer, Vorwort ohne Unterkapitel bleibt dabei', () => {
    n = 0
    const liste = [k(1), k(1), k(2), k(2), k(2), k(1), k(2), k(2), k(2), k(2)]
    const u = waehleUeberblick(liste)
    expect(u.tiefe).toBe(2)
    expect(titelAus(liste, u.orders)).toEqual([1, 3, 4, 5, 7, 8, 9, 10])
  })

  it('bleibt oben, wenn die tiefere Ebene mehr als 12 hätte', () => {
    n = 0
    const liste = [k(1), ...Array.from({ length: 8 }, () => k(2)), k(1), ...Array.from({ length: 8 }, () => k(2))]
    const u = waehleUeberblick(liste)
    expect(u.tiefe).toBe(1)
    expect(u.orders.size).toBe(2)
  })

  it('mehr als 12 schon oben: keine erfundene Gruppe, aber ein Befund', () => {
    n = 0
    const u = waehleUeberblick(Array.from({ length: 15 }, () => k(1)))
    expect(u.orders.size).toBe(15)
    expect(u.befund).toContain('mehr als 12')
  })

  it('Unterkapitel, die eine Ebene überspringen, gehen nicht verloren', () => {
    n = 0
    // Ebene 2 ergaebe nur 3 Eintraege (Kapitel 1 als Ganzes, 5, 6) — zu grob, also Ebene 3.
    const liste = [k(1), k(3), k(3), k(1), k(2), k(2)]
    const u = waehleUeberblick(liste)
    expect(u.tiefe).toBe(3)
    expect(titelAus(liste, u.orders)).toEqual([2, 3, 5, 6])
  })
})
