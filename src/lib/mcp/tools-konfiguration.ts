/**
 * @fileoverview MCP-Werkzeuge `konfiguration_lesen` und `konfiguration_setzen` (Welle D).
 *
 * @description
 * Konfiguration ist Vertrag: Was die Bruecke setzt, prueft dasselbe Schema
 * wie das Settings-Formular (`chat-config-validation.ts`, inkl.
 * Platzhalter-Querpruefung der Antwortregeln gegen die Facetten). Nur
 * Owner; nur genannte Bereiche aendern sich; Infrastruktur (Embeddings,
 * Vektor-Store) ist lesbar, nicht setzbar. Sprachmodelle fuer Transformation
 * und Chat setzt seit 03.12.2026 der Bereich `modelle` (nur aktive Modelle
 * der KS-Liste, `konfiguration-modelle.ts`). Die Veroeffentlichung hat ihr
 * eigenes Werkzeug (veroeffentlichung_setzen) — hier nur lesbar.
 *
 * @module mcp
 */

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { LibraryService } from '@/lib/services/library-service'
import { speicherEmailFuerEinrichten, verlangeEinrichten } from '@/lib/repositories/library-prozessbegleitung'
import type { Library, LibraryChatConfig } from '@/types/library'
import { formatiereChatKonfigurationFehler, validiereChatKonfiguration } from '@/lib/services/chat-config-validation'
import { BEREICHE, chatSicht, wendeKonfigurationAn, CHAT_SETZBAR, GALERIE_SETZBAR } from './konfiguration-bereiche'
import { REGELSATZ_NAME_RE } from '@/lib/chat/antwortregeln'
import { ANTWORT_ART_BESCHREIBUNG_MAX, ANTWORT_ART_LABEL_MAX } from '@ks/contracts'
import { SUPPORTED_LOCALES } from '@ks/i18n'
import { BEGRUENDUNG, mitProtokoll } from './protokoll'
import { LIBRARY_ID, errorResult, jsonResult, mcpUserEmail, requireLibrary } from './tool-shared'
import { veroeffentlichungSicht } from './tools-website-veroeffentlichung'
import { modelleSicht, wendeModelleAn } from './konfiguration-modelle'
import { listeAlleModelle } from '@/lib/db/llm-models-admin-repo'
import type { ListenModell } from '@/lib/llm-models/modell-verwendung'
import { libraryDateiNachSpeichern } from '@/lib/library/library-datei-nachziehen'
import { originaleSicht, wendeOriginaleAn } from './konfiguration-originale'
import type { OriginalDisplay, OriginalStorage } from '@/lib/originale/originale'

/** KS-Liste der Sprachmodelle (aktive und abgeschaltete) — nur ID und Stand. */
async function modellListe(): Promise<ListenModell[]> {
  return (await listeAlleModelle()).map((m) => ({ modelId: m.modelId, isActive: m.isActive }))
}

type SecretaryKonfig = NonNullable<Library['config']>['secretaryService']

export function registerKonfigurationTools(server: McpServer): void {
  server.registerTool(
    'konfiguration_lesen',
    {
      title: 'Library-Konfiguration lesen (liest nur)',
      description:
        'Liest die Konfiguration einer Library je Bereich: facetten (gallery.facets, JSON-Form des ' +
        'Facetten-Editors inkl. Woerterbuch werte), antwortregeln ({ text, varianten, bezeichnungen }: Text mit Platzhaltern, benannte Regelsaetze { name: text } und deren Bezeichnungen fuer Besucher { name: { label, description? } }), chat ' +
        '(Platzhalter, Sprache, Charakter, Perspektive; Embeddings und Vektor-Store nur lesbar), galerie ' +
        '(detailViewType, Sortierung, Gruppierung), veroeffentlichung (wie veroeffentlichung_lesen), modelle ' +
        '({ transformation, chat } je { gespeichert, status: aktiv|abgeschaltet|fehlt|ungueltig|leer }, vorgaben, waehlbar: IDs der aktiven ' +
        'Modelle der KS-Liste; transformation = secretaryService.llmModel, chat = chat.models.chat), originale ' +
        '({ originalStorage, originalDisplay } je { gespeichert, gilt, herkunft: library|vorgabe, erlaubt }: Vorgabe fuer Ablage und Anzeige des Originals, Welle Q2). Ohne bereich alle sieben. Liest nur.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        bereich: z.enum(BEREICHE).optional().describe('Ein Bereich; weglassen = alle'),
      },
    },
    async ({ libraryId, bereich }) => {
      try {
        const library = await requireLibrary(mcpUserEmail(), libraryId)
        const chat = library.config?.chat
        const liste = !bereich || bereich === 'modelle' ? await modellListe() : []
        const alle = {
          facetten: chatSicht(chat, 'facetten'),
          antwortregeln: chatSicht(chat, 'antwortregeln'),
          chat: chatSicht(chat, 'chat'),
          galerie: chatSicht(chat, 'galerie'),
          veroeffentlichung: veroeffentlichungSicht(library.config?.publicPublishing),
          modelle: modelleSicht(library.config, liste),
          originale: originaleSicht(library.config),
        }
        return jsonResult(bereich ? { libraryId, bereich, [bereich]: alle[bereich] } : { libraryId, ...alle })
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  server.registerTool(
    'konfiguration_setzen',
    {
      title: 'Library-Konfiguration setzen (SCHREIBT)',
      description:
        'Setzt Bereiche der Chat-Konfiguration mit derselben Pruefung wie das Formular: facetten ' +
        '(ersetzt gallery.facets als Ganzes, JSON-Form des Editor-Exports; Woerterbuch werte nur bei ' +
        'string/string[]; Basis-Facetten bleiben erzwungen), antwortregeln (Text; Platzhalter ' +
        '{{facette:key}}/{{legende:key}} muessen auf Facetten zeigen, sonst Abweisung; "" loescht), varianten ' +
        '({ name: text }: benannte Regelsaetze, Teil-Update je Name, "" loescht; eine Website-Sektion waehlt mit rules=<name>; Story-Modus und frage_stellen nutzen weiter antwortregeln), bezeichnungen ' +
        '({ name: { label, description? } }: Bezeichnung fuer Besucher; nur Regelsaetze MIT Bezeichnung stehen in der Fragen-Sektion der Website als Art der Antwort zur Wahl, davor immer die Zusammenfassung = antwortregeln; label "" nimmt den Regelsatz aus der Auswahl; localized { fr: { label, description } } = Fassungen je Oberflaechensprache, feldweise, "" loescht eine Fassung), chat ' +
        `(Teil-Update: ${[...CHAT_SETZBAR].join(', ')}), galerie (Teil-Update: ${[...GALERIE_SETZBAR].join(', ')}). ` +
        'modelle ({ transformation?, chat? }: Sprachmodell der Library fuer Transformation = secretaryService.llmModel bzw. Chat = ' +
        'chat.models.chat; nur die ID eines AKTIVEN Modells der KS-Liste, sonst Abweisung mit den waehlbaren IDs; "" entfernt das Feld, ' +
        'dann greift die Vorgabe; Antwort nennt vorher/nachher). originale ({ originalStorage?: keep|process_only, originalDisplay?: link|copy|none }: ' +
        'Vorgabe der Library fuer Ablage und Anzeige des Originals; "" entfernt das Feld, dann gilt keep bzw. copy; je Datei abweichend ueber ' +
        'dokument_felder_setzen mit original_storage / original_display). Fassungen je Oberflaechensprache (ADR 0014; en, de, it, fr, es): ' +
        'chat.localized { fr: { placeholder, maxCharsWarningMessage, footerText } } ersetzt die Fassungen als Ganzes; in facetten je Facette ' +
        'localized { fr: { label } } und je Woerterbuch-Wert localized { fr: { label, bedeutung } } — wert und metaKey bleiben, Filter-Adressen ' +
        'und Index aendern sich nicht. Besucher sehen die Fassung ihrer Sprache, sonst den Grundtext. Embeddings, Temperatur und Vektor-Store sind nicht setzbar; Veroeffentlichung ueber ' +
        'veroeffentlichung_setzen. Nach geaenderten Facetten tragen aeltere Chunks die neue Facette nicht — ' +
        'dann index_aktualisieren. Owner und Prozessbegleitung. Nur nach Bestaetigung durch den Menschen.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        facetten: z.array(z.record(z.unknown())).optional().describe('Komplette Facettenliste (ersetzt), JSON-Form des Facetten-Editors'),
        antwortregeln: z.string().max(20000).optional().describe('Antwortregeln-Text; "" loescht'),
        varianten: z.record(z.string().regex(REGELSATZ_NAME_RE, 'Name klein: a-z, 0-9, - und _'), z.string().max(20000)).optional().describe('Benannte Regelsaetze { name: text }; "" loescht den Regelsatz'),
        bezeichnungen: z.record(
          z.string().regex(REGELSATZ_NAME_RE, 'Name klein: a-z, 0-9, - und _'),
          z.object({
            label: z.string().max(ANTWORT_ART_LABEL_MAX),
            description: z.string().max(ANTWORT_ART_BESCHREIBUNG_MAX).optional(),
            localized: z.record(z.enum(SUPPORTED_LOCALES), z.object({
              label: z.string().max(ANTWORT_ART_LABEL_MAX).optional(),
              description: z.string().max(ANTWORT_ART_BESCHREIBUNG_MAX).optional(),
            }).strict()).optional(),
          }),
        ).optional().describe('Bezeichnung fuer Besucher je Regelsatz { name: { label, description? } }; label "" nimmt ihn aus der Auswahl'),
        chat: z.record(z.unknown()).optional().describe('Teil-Update der Chat-Einstellungen'),
        galerie: z.record(z.unknown()).optional().describe('Teil-Update der Galerie-Einstellungen'),
        modelle: z.object({
          transformation: z.string().optional().describe('modelId eines aktiven Modells fuer Transformationen; "" entfernt'),
          chat: z.string().optional().describe('modelId eines aktiven Modells fuer den Chat; "" entfernt'),
        }).strict().optional().describe('Sprachmodelle der Library (aus konfiguration_lesen bereich modelle, waehlbar)'),
        originale: z.object({
          originalStorage: z.string().optional().describe('keep | process_only; "" entfernt (Vorgabe keep)'),
          originalDisplay: z.string().optional().describe('link | copy | none; "" entfernt (Vorgabe copy)'),
        }).strict().optional().describe('Vorgabe fuer Ablage und Anzeige des Originals (Welle Q2)'),
        begruendung: BEGRUENDUNG,
      },
    },
    async ({ libraryId, facetten, antwortregeln, varianten, bezeichnungen, chat, galerie, modelle, originale, begruendung }) => {
      try {
        return await mitProtokoll({ werkzeug: 'konfiguration_setzen', libraryId, akteur: mcpUserEmail(), begruendung }, async () => {
          if ([facetten, antwortregeln, varianten, bezeichnungen, chat, galerie, modelle, originale].every((w) => w === undefined)) {
            throw new Error('facetten, antwortregeln, varianten, bezeichnungen, chat, galerie, modelle oder originale ist Pflicht')
          }
          const userEmail = mcpUserEmail()
          const service = LibraryService.getInstance()
          // BR6: Owner oder Prozessbegleitung; gespeichert wird im Dokument des Owners.
          await verlangeEinrichten(libraryId, userEmail, 'Die Konfiguration ändern')
          const speicherEmail = await speicherEmailFuerEinrichten(libraryId, userEmail)
          const library = await requireLibrary(userEmail, libraryId)
          const altChat = library.config?.chat as Record<string, unknown> | undefined
          const bereiche = wendeKonfigurationAn(altChat, { facetten, antwortregeln, varianten, bezeichnungen, chat, galerie })
          // Modelle zuletzt, auf den neuen Chat-Stand; secretaryService nur mit geaendertem llmModel (apiKey bleibt)
          const m = modelle ? wendeModelleAn({ ...library.config, chat: bereiche.chat }, modelle, await modellListe()) : undefined
          const neuChat = m?.chat ?? bereiche.chat
          const o = originale ? wendeOriginaleAn(library.config, originale) : undefined
          const geaendert = [...bereiche.geaendert, ...(m?.geaendert ?? []), ...(o?.geaendert ?? [])]
          const pruefung = validiereChatKonfiguration(neuChat)
          if (!pruefung.ok) throw new Error(formatiereChatKonfigurationFehler(pruefung.fehler))
          if (geaendert.length === 0) return jsonResult({ geaendert: [], modelle: m?.felder, hinweis: 'Nichts geaendert' })
          const ok = await service.updateLibrary(speicherEmail, {
            ...library,
            config: {
              ...library.config,
              chat: neuChat as LibraryChatConfig,
              ...(m?.geaendert.includes('modelle.transformation') ? { secretaryService: m.secretaryService as SecretaryKonfig } : {}),
              ...(o ? { originalStorage: o.originalStorage as OriginalStorage | undefined, originalDisplay: o.originalDisplay as OriginalDisplay | undefined } : {}),
            },
          })
          if (!ok) throw new Error('Library konnte nicht gespeichert werden')
          return jsonResult({
            geaendert,
            libraryDatei: await libraryDateiNachSpeichern(userEmail, libraryId),
            facetten: geaendert.includes('facetten') ? chatSicht(neuChat, 'facetten') : undefined,
            antwortregeln: geaendert.includes('antwortregeln') || geaendert.some((g) => g.startsWith('varianten.') || g.startsWith('bezeichnungen.')) ? chatSicht(neuChat, 'antwortregeln') : undefined,
            chat: geaendert.some((g) => g.startsWith('chat.')) ? chatSicht(neuChat, 'chat') : undefined,
            galerie: geaendert.some((g) => g.startsWith('galerie.')) ? chatSicht(neuChat, 'galerie') : undefined,
            modelle: m?.felder,
            originale: o?.geaendert.length ? originaleSicht({ originalStorage: o.originalStorage, originalDisplay: o.originalDisplay }) : undefined,
            hinweis: geaendert.includes('facetten')
              ? 'Facetten geaendert: Meta-Dokumente und Chunks tragen eine neue Facette erst nach index_aktualisieren; der Facetten-Cache der App laeuft bis zu 5 Minuten nach.'
              : null,
          })
        })
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
