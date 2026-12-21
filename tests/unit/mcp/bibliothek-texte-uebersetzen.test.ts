/**
 * @fileoverview Tests: `bibliothek_texte_uebersetzen` (ADR 0014) — sammelt alle
 * Besucher-Texte einer Library, laesst vorhandene Fassungen stehen, speichert
 * einmal am Ende, eine gescheiterte Sprache haelt die anderen nicht auf.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  requireLibrary: vi.fn(), isOwner: vi.fn(), updateLibrary: vi.fn(), translate: vi.fn(), protokoll: vi.fn(),
  registriert: new Map<string, { handler: (args: never) => Promise<unknown> }>(),
}))

vi.mock('@/lib/repositories/aktions-protokoll-repo', () => ({ protokolliereAktion: h.protokoll, MAX_BEGRUENDUNG: 500 }))
vi.mock('@/lib/services/library-service', () => ({
  LibraryService: { getInstance: () => ({ isOwner: h.isOwner, updateLibrary: h.updateLibrary }) },
}))
// BR6: Stufe einrichten; gespeichert wird im Dokument des Owners.
vi.mock('@/lib/repositories/library-prozessbegleitung', () => ({
  verlangeEinrichten: async () => {
    if (!(await h.isOwner())) throw new Error('Die Texte der Library übersetzen gehört zum Begleiten — das dürfen der Owner und die Prozessbegleitung.')
  },
  speicherEmailFuerEinrichten: async (_id: string, email: string) => email,
}))
vi.mock('@/lib/chat/common/translate-text-map', () => ({ translateTextMap: h.translate }))
vi.mock('@/lib/mcp/tool-shared', async () => {
  const { z } = await import('zod')
  return {
    LIBRARY_ID: z.string(),
    mcpUserEmail: () => 'owner@beispiel.org',
    requireLibrary: h.requireLibrary,
    jsonResult: (wert: unknown) => ({ ok: true, wert }),
    errorResult: (fehler: unknown) => ({ ok: false, fehler: (fehler as Error).message }),
  }
})

import { registerBibliothekTexteUebersetzenTool } from '@/lib/mcp/tools-bibliothek-texte-uebersetzen'
import { planeLibraryTexte } from '@/lib/library-texte/texte-planen'

interface Antwort { ok: boolean; fehler?: string; wert?: Record<string, unknown> }
const rufe = (args: Record<string, unknown>) =>
  h.registriert.get('bibliothek_texte_uebersetzen')!.handler(args as never) as Promise<Antwort>

function library() {
  return {
    id: 'lib-1', label: 'COP',
    config: {
      translations: { targetLocales: ['fr', 'it'] },
      publicPublishing: {
        slugName: 'cop', publicName: 'COP Climate Conferences', description: 'Sessions of the COP', isPublic: true,
        gallery: { headline: 'Discover', menuLabel: 'Sessions', localized: { fr: { headline: 'Découvrez' } } },
        mitreden: { headline: 'Join', href: '/x' },
      },
      chat: {
        placeholder: 'Ask',
        antwortregelnVarianten: { kurz: { text: 'R', label: 'Short' }, roh: 'nur Text' },
        gallery: { facets: [{ metaKey: 'themes', label: 'Theme', type: 'string[]', werte: [{ wert: 'gender', label: 'Gender', bedeutung: 'Gender action plan' }] }] },
      },
    },
  }
}

/** Uebersetzer-Attrappe: haengt die Sprache an. */
function uebersetzeMit(sprache: string) {
  return async ({ texte }: { texte: Record<string, string> }) =>
    Object.fromEntries(Object.entries(texte).map(([k, v]) => [k, `${v} [${sprache}]`]))
}

beforeEach(() => {
  vi.clearAllMocks()
  h.registriert.clear()
  registerBibliothekTexteUebersetzenTool({ registerTool: (name: string, _s: unknown, handler: never) => h.registriert.set(name, { handler }) } as never)
  h.isOwner.mockResolvedValue(true)
  h.updateLibrary.mockResolvedValue(true)
  h.protokoll.mockResolvedValue(undefined)
  h.requireLibrary.mockResolvedValue(library())
})

describe('planeLibraryTexte', () => {
  it('sammelt nur Texte mit Grundfassung; metaKey, wert, href und reine Regeltexte nicht', () => {
    const lib = library()
    const orte = planeLibraryTexte(lib.config.publicPublishing as never, lib.config.chat as never, 'fr').map((e) => `${e.ort}${e.vorhanden ? '*' : ''}`)
    expect(orte).toEqual([
      'publicName', 'description', 'gallery.headline*', 'gallery.menuLabel', 'mitreden.headline', 'chat.placeholder',
      'facetten.themes.label', 'facetten.themes.werte.gender.label', 'facetten.themes.werte.gender.bedeutung', 'bezeichnungen.kurz.label',
    ])
  })
})

describe('bibliothek_texte_uebersetzen', () => {
  it('probelauf: listet je Sprache, ruft kein Sprachmodell, speichert nichts', async () => {
    const a = await rufe({ libraryId: 'lib-1', probelauf: true, begruendung: 'Test' })
    expect(a.ok).toBe(true)
    const sprachen = a.wert?.sprachen as Array<{ sprache: string; vorhandenBelassen: number; orte: string[] }>
    expect(sprachen.map((s) => [s.sprache, s.vorhandenBelassen, s.orte.length])).toEqual([['fr', 1, 9], ['it', 0, 10]])
    expect(h.translate).not.toHaveBeenCalled()
    expect(h.updateLibrary).not.toHaveBeenCalled()
  })

  it('uebersetzt, laesst die vorhandene Fassung stehen und speichert einmal', async () => {
    h.translate.mockImplementation(async (args: { texte: Record<string, string>; targetLanguage: string }) => uebersetzeMit(args.targetLanguage)(args))
    const a = await rufe({ libraryId: 'lib-1', zielsprachen: ['fr'], quellsprache: 'en', begruendung: 'Test' })
    expect(a.ok).toBe(true)
    expect(h.updateLibrary).toHaveBeenCalledTimes(1)
    const cfg = h.updateLibrary.mock.calls[0][1].config
    expect(cfg.publicPublishing.gallery.localized.fr).toEqual({ headline: 'Découvrez', menuLabel: 'Sessions [fr]' })
    expect(cfg.publicPublishing.localized.fr.publicName).toBe('COP Climate Conferences [fr]')
    expect(cfg.publicPublishing.mitreden).toEqual({ headline: 'Join', href: '/x', localized: { fr: { headline: 'Join [fr]' } } })
    expect(cfg.chat.localized.fr.placeholder).toBe('Ask [fr]')
    expect(cfg.chat.gallery.facets[0].werte[0]).toMatchObject({ wert: 'gender', localized: { fr: { label: 'Gender [fr]', bedeutung: 'Gender action plan [fr]' } } })
    expect(cfg.chat.antwortregelnVarianten).toEqual({ kurz: { text: 'R', label: 'Short', localized: { fr: { label: 'Short [fr]' } } }, roh: 'nur Text' })
  })

  it('eine gescheiterte Sprache haelt die andere nicht auf; die Antwort nennt den Fehler', async () => {
    h.translate.mockImplementation(async (args: { texte: Record<string, string>; targetLanguage: string }) => {
      if (args.targetLanguage === 'it') throw new Error('Uebersetzung unvollstaendig: 1 von 10 Teilen fehlen (t3)')
      return uebersetzeMit(args.targetLanguage)(args)
    })
    const a = await rufe({ libraryId: 'lib-1', begruendung: 'Test' })
    const sprachen = a.wert?.sprachen as Array<{ sprache: string; uebersetzt: number; fehler?: string }>
    expect(sprachen).toEqual([
      { sprache: 'fr', uebersetzt: 9, vorhandenBelassen: 1 },
      { sprache: 'it', uebersetzt: 0, vorhandenBelassen: 0, fehler: 'Uebersetzung unvollstaendig: 1 von 10 Teilen fehlen (t3)' },
    ])
    const cfg = h.updateLibrary.mock.calls[0][1].config
    expect(cfg.chat.localized).toEqual({ fr: { placeholder: 'Ask [fr]' } })
  })

  it('nur mit Stufe einrichten; ohne Zielsprache ein Fehler mit dem Weg', async () => {
    h.isOwner.mockResolvedValueOnce(false)
    expect((await rufe({ libraryId: 'lib-1', begruendung: 'Test' })).fehler).toMatch(/Owner und die Prozessbegleitung/)
    expect((await rufe({ libraryId: 'lib-1', zielsprachen: ['en'], quellsprache: 'en', begruendung: 'Test' })).fehler).toMatch(/Keine Zielsprache/)
  })
})
