/**
 * @fileoverview MCP-Werkzeug `bibliothek_texte_uebersetzen` (ADR 0014, 04.12.2026).
 *
 * @description
 * Uebersetzt alle Texte, die eine Library Besuchern zeigt (Veroeffentlichung,
 * Galerie, Story, Mitreden, Chat-Texte, Facetten, Woerterbuch, Bezeichnungen
 * der Regelsaetze), in die gewuenschten Oberflaechensprachen und speichert sie
 * als Fassungen (`localized`). Vorhandene Fassungen bleiben, ausser
 * `ueberschreiben: true`. Ein Aufruf je Sprache (bei vielen Texten mehrere),
 * jedes Feld Pflicht (`translateTextMap`). Gespeichert wird einmal am Ende,
 * nach derselben Pruefung wie Formular und Bruecke; eine gescheiterte Sprache
 * nennt die Antwort, die anderen werden gespeichert.
 *
 * @module mcp
 */

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { SUPPORTED_LOCALES, type Locale } from '@ks/i18n'
import type { LibraryChatConfig } from '@ks/contracts'
import { LibraryService } from '@/lib/services/library-service'
import { validierePublicPublishing } from '@/lib/services/public-publishing-validation'
import { formatiereChatKonfigurationFehler, validiereChatKonfiguration } from '@/lib/services/chat-config-validation'
import { translateTextMap } from '@/lib/chat/common/translate-text-map'
import type { TargetLanguage } from '@/lib/chat/constants'
import { inStuecken, planeLibraryTexte } from '@/lib/library-texte/texte-planen'
import { BEGRUENDUNG, mitProtokoll } from './protokoll'
import { LIBRARY_ID, errorResult, jsonResult, mcpUserEmail, requireLibrary } from './tool-shared'
import { libraryDateiNachSpeichern } from '@/lib/library/library-datei-nachziehen'
import { speicherEmailFuerEinrichten, verlangeEinrichten } from '@/lib/repositories/library-prozessbegleitung'

/** Texte je Sprachmodell-Aufruf; darueber wird geteilt. */
const STUECK = 60
const HINWEIS = 'Kurzer Oberflächentext einer Web-Anwendung (Überschrift, Menüpunkt, Filtername, Erklärung). ' +
  'Markdown, Platzhalter wie {{…}} und Abkürzungen (z. B. COP, SBSTA, NDC) bleiben unverändert; Länge etwa wie das Original.'

interface SprachErgebnis {
  sprache: Locale
  uebersetzt: number
  vorhandenBelassen: number
  orte?: string[]
  fehler?: string
}

export function registerBibliothekTexteUebersetzenTool(server: McpServer): void {
  server.registerTool(
    'bibliothek_texte_uebersetzen',
    {
      title: 'Alle Besucher-Texte einer Library uebersetzen (SCHREIBT, Sprachmodell)',
      description:
        'Uebersetzt in einem Zug alle Texte, die eine Library Besuchern zeigt, in die Oberflaechensprachen ' +
        `(${SUPPORTED_LOCALES.join(', ')}) und speichert sie als Fassungen (ADR 0014): oeffentlicher Name und ` +
        'Beschreibung, Galerie-, Story- und Mitreden-Texte, Chat-Platzhalter/Hinweis/Fusszeile, Facetten-Namen, ' +
        'Woerterbuch-Werte (label, bedeutung) und Bezeichnungen der Regelsaetze. metaKey, wert, href und Regeltexte ' +
        'bleiben unveraendert. Zielsprachen: `zielsprachen`, sonst die der Library (Einstellungen → Uebersetzungen); ' +
        'die Quellsprache (`quellsprache`, Sprache der Grundtexte) entfaellt als Ziel. Vorhandene Fassungen bleiben ' +
        'stehen, ausser `ueberschreiben: true`. `probelauf: true` nennt nur, was uebersetzt wuerde (kein Sprachmodell, ' +
        'nichts gespeichert). Ein Sprachmodell-Aufruf je Sprache (je 60 Texte einer); Antwort je Sprache mit Zahl ' +
        'und Fehler. Owner und Prozessbegleitung, nur nach Bestaetigung durch den Menschen.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        zielsprachen: z.array(z.enum(SUPPORTED_LOCALES)).min(1).max(SUPPORTED_LOCALES.length).optional()
          .describe('Zielsprachen; ohne Angabe die der Library'),
        quellsprache: z.enum(SUPPORTED_LOCALES).optional().describe('Sprache der Grundtexte; entfaellt als Ziel'),
        ueberschreiben: z.boolean().optional().describe('true = auch vorhandene Fassungen neu uebersetzen (Vorgabe false)'),
        probelauf: z.boolean().optional().describe('true = nur auflisten, nichts uebersetzen oder speichern'),
        begruendung: BEGRUENDUNG,
      },
    },
    async ({ libraryId, zielsprachen, quellsprache, ueberschreiben, probelauf, begruendung }) => {
      try {
        return await mitProtokoll({ werkzeug: 'bibliothek_texte_uebersetzen', libraryId, akteur: mcpUserEmail(), begruendung }, async () => {
          const userEmail = mcpUserEmail()
          const service = LibraryService.getInstance()
          // BR6: Owner oder Prozessbegleitung; gespeichert wird im Dokument des Owners.
          await verlangeEinrichten(libraryId, userEmail, 'Die Texte der Library übersetzen')
          const speicherEmail = await speicherEmailFuerEinrichten(libraryId, userEmail)
          const library = await requireLibrary(userEmail, libraryId)
          const ziele = (zielsprachen ?? library.config?.translations?.targetLocales ?? []).filter((l) => l !== quellsprache)
          if (ziele.length === 0) {
            throw new Error('Keine Zielsprache: zielsprachen angeben oder in den Einstellungen der Library Zielsprachen setzen')
          }
          // Arbeitskopien — die Setzer schreiben hier hinein, gespeichert wird am Ende.
          const pub = structuredClone(library.config?.publicPublishing)
          const chat = structuredClone(library.config?.chat) as LibraryChatConfig | undefined
          const ergebnisse: SprachErgebnis[] = []
          for (const sprache of ziele) {
            const alle = planeLibraryTexte(pub, chat, sprache)
            const offen = alle.filter((e) => ueberschreiben === true || !e.vorhanden)
            const ergebnis: SprachErgebnis = { sprache, uebersetzt: 0, vorhandenBelassen: alle.length - offen.length }
            if (probelauf) {
              ergebnisse.push({ ...ergebnis, orte: offen.map((e) => e.ort) })
              continue
            }
            try {
              for (const stueck of inStuecken(offen, STUECK)) {
                const texte = Object.fromEntries(stueck.map((e, i) => [`t${i + 1}`, e.text]))
                const antwort = await translateTextMap({
                  texte, targetLanguage: sprache as TargetLanguage, sourceLanguage: quellsprache, hinweis: HINWEIS,
                  apiKey: library.config?.publicPublishing?.apiKey,
                })
                stueck.forEach((e, i) => e.setze(antwort[`t${i + 1}`].trim()))
                ergebnis.uebersetzt += stueck.length
              }
            } catch (error) {
              ergebnis.fehler = error instanceof Error ? error.message : String(error)
            }
            ergebnisse.push(ergebnis)
          }
          if (probelauf || ergebnisse.every((e) => e.uebersetzt === 0)) {
            return jsonResult({ gespeichert: false, probelauf: probelauf === true, sprachen: ergebnisse })
          }
          if (pub) {
            const verletzung = validierePublicPublishing(pub)
            if (verletzung) throw new Error(verletzung)
          }
          if (chat) {
            const pruefung = validiereChatKonfiguration(chat)
            if (!pruefung.ok) throw new Error(formatiereChatKonfigurationFehler(pruefung.fehler))
          }
          const ok = await service.updateLibrary(speicherEmail, {
            ...library,
            config: { ...library.config, ...(pub ? { publicPublishing: pub } : {}), ...(chat ? { chat } : {}) },
          })
          if (!ok) throw new Error('Library konnte nicht gespeichert werden')
          return jsonResult({
            gespeichert: true,
            libraryDatei: await libraryDateiNachSpeichern(userEmail, libraryId),
            sprachen: ergebnisse,
            hinweis: 'Fassungen lesen: veroeffentlichung_lesen (localized je Gruppe) und konfiguration_lesen (chat, facetten, antwortregeln). ' +
              'Der Facetten-Cache der App laeuft bis zu 5 Minuten nach.',
          })
        })
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
