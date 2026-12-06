/**
 * @fileoverview MCP-Werkzeuge `uebersetzungen_lesen` und `uebersetzung_korrigieren` (03.12.2026).
 *
 * @description
 * Derselbe Weg wie der Reiter „Uebersetzungen" in der Transformation des Archivs:
 * je Sprache Original und wirksame Uebersetzung je Feld, der Seitentext je Abschnitt.
 * Eine Korrektur sperrt Feld oder Abschnitt gegen Neu-Uebersetzen; aendert sich das
 * Original, wird sie „ueberholt" und der Mensch entscheidet. Website-Seiten werden
 * beim Speichern auf Sektions-Marker und Bild-Adressen geprueft. Logik in
 * `src/lib/doc-translations/`, hier nur Ein- und Ausgabe.
 *
 * @module mcp
 */

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { isModeratorOrOwner } from '@/lib/repositories/library-members-repo'
import { loadDocTranslations, mutateDocTranslation } from '@/lib/doc-translations/service'
import { TranslationInputError, type MutationAction } from '@/lib/doc-translations/mutations'
import { BEGRUENDUNG, mitProtokoll } from './protokoll'
import { LIBRARY_ID, errorResult, jsonResult, mcpUserEmail, requireLibrary } from './tool-shared'
import { parseZeile, spracheKompakt, wendeErsetzungenAn } from './uebersetzung-korrigieren'

const SOURCE_ID = z.string().min(1).describe('Storage-Id der Quelle (= fileId des Galerie-Eintrags)')
const SPRACHE = z.string().min(2).max(5).describe('Zielsprache, z. B. de')

const AKTIONEN: Record<'speichern' | 'verwerfen' | 'behalten', MutationAction> = { speichern: 'save', verwerfen: 'discard', behalten: 'keep' }

const ERSETZUNG = z.object({
  alt: z.string().min(1).describe('Woertlicher Text in der jetzigen Uebersetzung — muss GENAU EINMAL vorkommen (ausser alle: true)'),
  neu: z.string().describe('Was an die Stelle tritt'),
  alle: z.boolean().optional().describe('true = jedes Vorkommen ersetzen'),
})

export function registerUebersetzungKorrigierenTools(server: McpServer): void {
  server.registerTool(
    'uebersetzungen_lesen',
    {
      title: 'Uebersetzungen eines Galerie-Eintrags lesen (Original und Uebersetzung je Feld und Abschnitt)',
      description:
        'Zeigt je Zielsprache Original und wirksame Uebersetzung (maschinell plus Hand-Korrekturen) — je Textfeld, der ' +
        'Seitentext je Abschnitt (Sektions-Bloecke, sonst Ueberschriften der Ebene 1 und 2). status je Zeile: machine ' +
        '(gilt als angenommen), manual (von Hand korrigiert, gesperrt gegen Neu-Uebersetzen), outdated (Original nach der ' +
        'Uebersetzung geaendert), missing. zeile ist die Kennung fuer uebersetzung_korrigieren. Liest nur.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        sourceId: SOURCE_ID,
        sprache: SPRACHE.optional().describe('Nur diese Sprache; ohne Angabe alle'),
        nurAuffaelliges: z.boolean().optional().describe('true = nur ueberholte und fehlende Zeilen (Vorgabe false)'),
        ohneOriginal: z.boolean().optional().describe('true = Originaltext weglassen, spart Platz (Vorgabe false)'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ libraryId, sourceId, sprache, nurAuffaelliges, ohneOriginal }) => {
      try {
        const userEmail = mcpUserEmail()
        const library = await requireLibrary(userEmail, libraryId)
        const state = await loadDocTranslations(library, sourceId, await isModeratorOrOwner(libraryId, userEmail))
        if (!state.exists) throw new Error('Kein Galerie-Eintrag zu dieser Quelle — erst dokument_publizieren')
        const sprachen = sprache ? state.locales.filter((l) => l.locale === sprache) : state.locales
        if (sprache && sprachen.length === 0) {
          throw new Error(`Sprache „${sprache}" ist fuer dieses Dokument nicht vorgesehen — vorhanden: ${state.locales.map((l) => l.locale).join(', ') || 'keine'}`)
        }
        const optionen = { nurAuffaelliges: nurAuffaelliges === true, ohneOriginal: ohneOriginal === true }
        return jsonResult({
          quellsprache: state.sourceLocale,
          detailViewType: state.viewType,
          darfKorrigieren: state.canEdit,
          sprachen: sprachen.map((l) => spracheKompakt(l, optionen)),
        })
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  server.registerTool(
    'uebersetzung_korrigieren',
    {
      title: 'Uebersetzung von Hand korrigieren (SCHREIBT, ohne Sprachmodell)',
      description:
        'Korrigiert ein Feld oder einen Abschnitt einer Uebersetzung — wie der Reiter „Uebersetzungen" im Archiv. ' +
        'zeile aus uebersetzungen_lesen. aktion speichern: neuer Text als text ODER als ersetzen (Ersetzungen in der ' +
        'jetzigen Uebersetzung, alt muss genau einmal vorkommen). Die Korrektur bleibt beim Neu-Uebersetzen ' +
        '(dokument_uebersetzen) und beim Neu-Einlesen stehen. verwerfen: maschinelle Fassung gilt wieder (auch fuer ' +
        'orphan:<n>). behalten: eine ueberholte Fassung als aktuell bestaetigen. bisher (optional) schuetzt vor ' +
        'gleichzeitigen Aenderungen. Website-Seiten: Sektions-Marker und Bild-Adressen muessen bleiben. Nur Owner und ' +
        'Moderation, nur nach Bestaetigung durch den Menschen.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        sourceId: SOURCE_ID,
        sprache: SPRACHE,
        zeile: z.string().min(1).describe('field:<schluessel>, section:<n> oder orphan:<n> aus uebersetzungen_lesen'),
        aktion: z.enum(['speichern', 'verwerfen', 'behalten']),
        text: z.string().optional().describe('speichern: vollstaendiger neuer Text der Zeile'),
        ersetzen: z.array(ERSETZUNG).min(1).max(20).optional().describe('speichern: Ersetzungen statt text'),
        bisher: z.string().optional().describe('Erwartete jetzige Uebersetzung; weicht sie ab, wird nichts geschrieben'),
        begruendung: BEGRUENDUNG,
      },
      annotations: { readOnlyHint: false },
    },
    async ({ libraryId, sourceId, sprache, zeile, aktion, text, ersetzen, bisher, begruendung }) => {
      try {
        return await mitProtokoll(
          { werkzeug: 'uebersetzung_korrigieren', libraryId, akteur: mcpUserEmail(), begruendung, sourceId },
          async () => {
            const userEmail = mcpUserEmail()
            const library = await requireLibrary(userEmail, libraryId)
            if (!(await isModeratorOrOwner(libraryId, userEmail))) {
              throw new Error(`Nur Owner und Moderation der Library ${libraryId} duerfen Uebersetzungen korrigieren`)
            }
            const target = parseZeile(zeile)
            if (aktion !== 'speichern' && (text !== undefined || ersetzen !== undefined)) {
              throw new TranslationInputError(`text und ersetzen gehoeren nur zu speichern, nicht zu ${aktion}`)
            }
            if (aktion === 'speichern' && (text === undefined) === (ersetzen === undefined)) {
              throw new TranslationInputError('speichern braucht genau eines von text oder ersetzen')
            }
            const vorher = await loadDocTranslations(library, sourceId, true)
            const zeileVorher = vorher.locales.find((l) => l.locale === sprache)?.rows.find((r) => r.id === zeile)
            if (bisher !== undefined && target.kind !== 'orphan' && zeileVorher?.translation?.trim() !== bisher.trim()) {
              throw new TranslationInputError('Die Übersetzung hat sich inzwischen geändert — erst uebersetzungen_lesen, dann erneut')
            }
            let wert = text
            if (ersetzen) {
              if (!zeileVorher || zeileVorher.translation === null) throw new TranslationInputError(`Zeile ${zeile} hat noch keine Übersetzung`)
              wert = wendeErsetzungenAn(zeileVorher.translation, ersetzen)
            }
            await mutateDocTranslation({ library, fileId: sourceId, locale: sprache, action: AKTIONEN[aktion], target, value: wert, userEmail })
            const nachher = (await loadDocTranslations(library, sourceId, true)).locales.find((l) => l.locale === sprache)
            if (!nachher) throw new Error(`Sprache ${sprache} nach dem Schreiben nicht mehr lesbar`)
            const sicht = spracheKompakt(nachher, { nurAuffaelliges: false, ohneOriginal: true })
            return jsonResult({
              ...sicht,
              zeilen: (sicht.zeilen as Array<{ zeile: string }>).filter((z) => z.zeile === zeile),
              naechsterSchritt: 'Die Seite zeigt die Korrektur sofort. Neu-Uebersetzen (dokument_uebersetzen) laesst sie stehen.',
            })
          },
        )
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
