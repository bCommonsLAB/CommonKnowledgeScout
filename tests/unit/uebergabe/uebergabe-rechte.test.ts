/**
 * @fileoverview BR7 (Vorhaben 5): Wer darf eine Quelle samt Familie in eine
 * andere Library geben? Die vier Faelle aus dem Auftrag, mit der echten
 * Stufen-Pruefung (`libraryMitStufe`) und Rollen je Library.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FernRecht } from '@/lib/geraete/fern-eintrag'

const h = vi.hoisted(() => ({
  /** Rolle je `person|library`: owner, co-creator, reader. */
  rollen: new Map<string, string>(),
}))
const rolle = (userEmail: string, libraryId: string) => h.rollen.get(`${userEmail}|${libraryId}`)

vi.mock('@/lib/geraete/fern-rechte', () => ({
  libraryMitRecht: async (recht: FernRecht, userEmail: string, libraryId: string) => {
    const r = rolle(userEmail, libraryId)
    if (!r) return null
    const lib = { id: libraryId, label: libraryId === 'ich' ? 'Ich-Raum' : 'Wir-Raum', type: 'onedrive' }
    if (recht === 'library-mitgestalten') return r === 'owner' || r === 'co-creator' ? lib : null
    return lib
  },
}))
vi.mock('@/lib/services/library-service', () => ({
  LibraryService: { getInstance: () => ({ isOwner: async (userEmail: string, libraryId: string) => rolle(userEmail, libraryId) === 'owner' }) },
}))
vi.mock('@/lib/repositories/library-members-repo', () => ({
  getActiveMemberRole: async (libraryId: string, userEmail: string) => (rolle(userEmail, libraryId) === 'co-creator' ? 'co-creator' : null),
}))
vi.mock('@/lib/repositories/library-geteilter-zugang', () => ({
  geteilterZugang: async () => ({ moeglich: () => true, pflegtFelder: async () => false, begleitet: async () => false }),
}))
vi.mock('@/lib/repositories/library-prozessbegleitung', () => ({
  darfEinrichten: async (libraryId: string, userEmail: string) => rolle(userEmail, libraryId) === 'owner',
}))

import { pruefeAufnahmeRecht, pruefeUebergabeRechte, stufeInHerkunft } from '@/lib/uebergabe/uebergabe-rechte'

const TN = 'teilnehmerin@example.org'

beforeEach(() => {
  h.rollen.clear()
})

describe('Kopie aus dem Ich-Raum in den Wir-Raum (herkunft: behalten)', () => {
  it('Owner in A, Co-Creator in B: geht', async () => {
    h.rollen.set(`${TN}|ich`, 'owner')
    h.rollen.set(`${TN}|wir`, 'co-creator')
    const libs = await pruefeUebergabeRechte({ userEmail: TN, vonLibraryId: 'ich', nachLibraryId: 'wir', herkunft: 'behalten' })
    expect([libs.von.id, libs.nach.id]).toEqual(['ich', 'wir'])
  })

  it('Leserin in B: abgelehnt, mit Library, Stufe und Rolle im Klartext', async () => {
    h.rollen.set(`${TN}|ich`, 'owner')
    h.rollen.set(`${TN}|wir`, 'reader')
    await expect(pruefeUebergabeRechte({ userEmail: TN, vonLibraryId: 'ich', nachLibraryId: 'wir', herkunft: 'behalten' }))
      .rejects.toThrow(/Ziel-Library\) braucht in der Library wir die Stufe „mitgestalten“.*Deine Rolle dort: Leserin/)
  })

  it('ohne Zugang zu B: „nicht gefunden oder kein Zugriff“, nichts ueber B verraten', async () => {
    h.rollen.set(`${TN}|ich`, 'owner')
    await expect(pruefeUebergabeRechte({ userEmail: TN, vonLibraryId: 'ich', nachLibraryId: 'wir', herkunft: 'behalten' }))
      .rejects.toThrow('Bibliothek nicht gefunden oder kein Zugriff: wir')
  })

  it('Co-Creator in A und B: Kopie geht (Mitreden in beiden)', async () => {
    h.rollen.set(`${TN}|ich`, 'co-creator')
    h.rollen.set(`${TN}|wir`, 'co-creator')
    await expect(pruefeUebergabeRechte({ userEmail: TN, vonLibraryId: 'ich', nachLibraryId: 'wir', herkunft: 'behalten' })).resolves.toBeDefined()
  })

  it('Leserin in A: keine Kopie (Verweis-Datei in A waere Schreiben)', async () => {
    h.rollen.set(`${TN}|ich`, 'reader')
    h.rollen.set(`${TN}|wir`, 'co-creator')
    await expect(pruefeUebergabeRechte({ userEmail: TN, vonLibraryId: 'ich', nachLibraryId: 'wir', herkunft: 'behalten' }))
      .rejects.toThrow(/braucht in der Library ich die Stufe „mitgestalten“/)
  })
})

describe('Original verschieben (herkunft: verwerfen)', () => {
  it('Co-Creator in A: abgelehnt, Stufe owner genannt — kein stilles Ausweichen auf Kopie', async () => {
    h.rollen.set(`${TN}|ich`, 'co-creator')
    h.rollen.set(`${TN}|wir`, 'co-creator')
    await expect(pruefeUebergabeRechte({ userEmail: TN, vonLibraryId: 'ich', nachLibraryId: 'wir', herkunft: 'verwerfen' }))
      .rejects.toThrow(/herkunft: verwerfen.*braucht in der Library ich die Stufe „owner“.*Deine Rolle dort: Co-Creator/)
  })

  it('Owner beider Libraries: wie bisher, beide Varianten gehen', async () => {
    h.rollen.set(`${TN}|ich`, 'owner')
    h.rollen.set(`${TN}|wir`, 'owner')
    for (const herkunft of ['behalten', 'verwerfen'] as const) {
      await expect(pruefeUebergabeRechte({ userEmail: TN, vonLibraryId: 'ich', nachLibraryId: 'wir', herkunft })).resolves.toBeDefined()
    }
  })
})

describe('Grenzen', () => {
  it('dieselbe Library ist kein Ziel', async () => {
    await expect(pruefeUebergabeRechte({ userEmail: TN, vonLibraryId: 'ich', nachLibraryId: 'ich', herkunft: 'behalten' }))
      .rejects.toThrow('familie_umziehen')
  })

  it('Stufe je Herkunft; Unbekanntes wirft', () => {
    expect(stufeInHerkunft('behalten')).toBe('mitgestalten')
    expect(stufeInHerkunft('verwerfen')).toBe('owner')
    expect(() => stufeInHerkunft('loeschen' as never)).toThrow('Unbekannte Herkunft')
  })
})

describe('P3: die eben uebergebene Kopie aufnehmen (ohne Stufe einrichten)', () => {
  const aufnehmen = (sourceId: string) =>
    pruefeAufnahmeRecht({ userEmail: TN, nachLibraryId: 'wir', sourceId, uebergebeneSourceIds: ['kopie-1'] })

  it('Co-Creator in B nimmt die eigene Kopie auf: geht', async () => {
    h.rollen.set(`${TN}|wir`, 'co-creator')
    await expect(aufnehmen('kopie-1')).resolves.toBeUndefined()
  })

  it('Co-Creator in B will eine ANDERE Datei aufnehmen: abgelehnt, mit dem Weg ueber index_aktualisieren', async () => {
    h.rollen.set(`${TN}|wir`, 'co-creator')
    await expect(aufnehmen('fremd-7')).rejects.toThrow(/nur für die eben übergebene Kopie — fremd-7 gehört nicht zu dieser Übergabe.*index_aktualisieren/)
  })

  it('Leserin in B: abgelehnt, auch fuer die Kopie', async () => {
    h.rollen.set(`${TN}|wir`, 'reader')
    await expect(aufnehmen('kopie-1')).rejects.toThrow(/aufnehmen \(Ziel-Library\) braucht in der Library wir die Stufe „mitgestalten“.*Leserin/)
  })
})
