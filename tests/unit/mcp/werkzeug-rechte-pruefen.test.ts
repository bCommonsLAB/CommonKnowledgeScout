/**
 * @fileoverview BR1 (Vorhaben 5): `libraryMitStufe` — wer welche Stufe hat und
 * was der Fehler sagt (Abnahme aus dem Plan: Leserin, Co-Creator, Owner).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FernRecht } from '@/lib/geraete/fern-eintrag'

const h = vi.hoisted(() => ({
  /** Rolle je Person: owner, co-creator, moderator, reader (genehmigte Anfrage) oder keine. */
  rollen: new Map<string, string>(),
}))

const LIB = { id: 'lib', type: 'onedrive', label: 'Wir-Raum' }

vi.mock('@/lib/geraete/fern-rechte', () => ({
  libraryMitRecht: async (recht: FernRecht, userEmail: string) => {
    const rolle = h.rollen.get(userEmail)
    if (!rolle) return null
    if (recht === 'library-mitgestalten') return ['owner', 'co-creator', 'begleitung'].includes(rolle) ? LIB : null
    return LIB
  },
}))
vi.mock('@/lib/services/library-service', () => ({
  LibraryService: { getInstance: () => ({ isOwner: async (userEmail: string) => h.rollen.get(userEmail) === 'owner' }) },
}))
vi.mock('@/lib/repositories/library-members-repo', () => ({
  getActiveMemberRole: async (_id: string, userEmail: string) => {
    const rolle = h.rollen.get(userEmail)
    if (rolle === 'begleitung') return 'co-creator'
    return rolle === 'reader' || rolle === 'owner' || rolle === undefined ? null : rolle
  },
}))
vi.mock('@/lib/repositories/library-geteilter-zugang', () => ({
  geteilterZugang: async () => ({ moeglich: () => true, pflegtFelder: async () => false, begleitet: async (_id: string, userEmail: string) => h.rollen.get(userEmail) === 'begleitung' }),
}))
// BR6: dieselbe Regel wie `darfEinrichten` — Owner oder Co-Creator mit Zusatz.
vi.mock('@/lib/repositories/library-prozessbegleitung', () => ({
  darfEinrichten: async (_id: string, userEmail: string) => ['owner', 'begleitung'].includes(h.rollen.get(userEmail) ?? ''),
}))

import { libraryMitStufe } from '@/lib/mcp/werkzeug-rechte-pruefen'

beforeEach(() => {
  h.rollen.clear()
  h.rollen.set('owner@example.org', 'owner')
  h.rollen.set('cc@example.org', 'co-creator')
  h.rollen.set('mod@example.org', 'moderator')
  h.rollen.set('leserin@example.org', 'reader')
  h.rollen.set('begleitung@example.org', 'begleitung')
})

describe('Leserin', () => {
  it('liest, darf aber nicht mitgestalten — Klartext mit Werkzeug, Stufe und Rolle', async () => {
    await expect(libraryMitStufe('lesen', 'leserin@example.org', 'lib', 'ordner_listen')).resolves.toBe(LIB)
    await expect(libraryMitStufe('mitgestalten', 'leserin@example.org', 'lib', 'datei_anlegen'))
      .rejects.toThrow('datei_anlegen braucht in der Library lib die Stufe „mitgestalten“ (Mitreden: Inhalte aufnehmen, ändern, veröffentlichen, entfernen) — das dürfen Owner und Co-Creators. Deine Rolle dort: Leserin (genehmigte Zugriffsanfrage).')
  })
})

describe('Co-Creator', () => {
  it('gestaltet mit, richtet aber nicht ein', async () => {
    await expect(libraryMitStufe('mitgestalten', 'cc@example.org', 'lib', 'dokument_publizieren')).resolves.toBe(LIB)
    await expect(libraryMitStufe('einrichten', 'cc@example.org', 'lib', 'konfiguration_setzen'))
      .rejects.toThrow(/konfiguration_setzen braucht .* „einrichten“ .* das dürfen Owner und Prozessbegleitung\. Deine Rolle dort: Co-Creator\./)
    await expect(libraryMitStufe('owner', 'cc@example.org', 'lib', 'adresse_setzen')).rejects.toThrow(/das darf nur der Owner\. Deine Rolle dort: Co-Creator/)
  })
})

describe('Co-Creator mit Prozessbegleitung (BR6)', () => {
  it('gestaltet mit und richtet ein, gibt aber nie Gast', async () => {
    await expect(libraryMitStufe('mitgestalten', 'begleitung@example.org', 'lib', 'datei_anlegen')).resolves.toBe(LIB)
    await expect(libraryMitStufe('einrichten', 'begleitung@example.org', 'lib', 'vorlage_schreiben')).resolves.toBe(LIB)
    await expect(libraryMitStufe('owner', 'begleitung@example.org', 'lib', 'adresse_setzen'))
      .rejects.toThrow(/das darf nur der Owner\. Deine Rolle dort: Co-Creator mit Prozessbegleitung\./)
  })
})

describe('Moderator', () => {
  it('kommt nur durch lesen — Moderation bekommt einrichten nicht (BR6)', async () => {
    await expect(libraryMitStufe('lesen', 'mod@example.org', 'lib', 'fragen_log')).resolves.toBe(LIB)
    await expect(libraryMitStufe('mitgestalten', 'mod@example.org', 'lib', 'fragen_log')).rejects.toThrow(/Deine Rolle dort: Moderator\./)
    await expect(libraryMitStufe('einrichten', 'mod@example.org', 'lib', 'konfiguration_setzen')).rejects.toThrow(/Deine Rolle dort: Moderator\./)
  })
})

describe('Owner', () => {
  it('hat alle Stufen', async () => {
    for (const stufe of ['lesen', 'mitgestalten', 'einrichten', 'owner'] as const) {
      await expect(libraryMitStufe(stufe, 'owner@example.org', 'lib', 'x')).resolves.toBe(LIB)
    }
  })
})

describe('ohne Zugang', () => {
  it('verraet nicht, dass es die Library gibt — auch nicht bei hoeheren Stufen', async () => {
    await expect(libraryMitStufe('lesen', 'fremd@example.org', 'lib', 'datei_lesen')).rejects.toThrow('Bibliothek nicht gefunden oder kein Zugriff: lib')
    await expect(libraryMitStufe('owner', 'fremd@example.org', 'lib', 'adresse_setzen')).rejects.toThrow('Bibliothek nicht gefunden oder kein Zugriff: lib')
  })
})
