/**
 * @fileoverview Storage-Werkzeuge: `speicher_info`, `loeschen` (Welle ST4).
 *
 * @description
 * Die beiden gehoeren zusammen, und zwar nicht aus Bequemlichkeit: Ob
 * `loeschen` ueberhaupt angeboten werden darf, haengt an genau der Auskunft,
 * die `speicher_info` gibt.
 *
 * Die Archiv-Grundregel lautet „Geloescht wird nie". Als am 27.08.2026
 * `ORDNUNGSZUSTAND.md` entfernt wurde, war die Rueckmeldung „im Papierkorb,
 * 93 Tage wiederherstellbar" — genau die Zusicherung, die es braucht. Diese
 * Zusicherung gilt aber NICHT ueberall: der Filesystem-Provider loescht hart
 * (`fs.rm`/`fs.unlink`). Deshalb verweigert `loeschen` dort den Papierkorb-
 * Modus, statt eine Wiederherstellbarkeit zu behaupten, die es nicht gibt.
 *
 * @module mcp/storage
 */

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { loescheQuelle } from '@/lib/quelle-loeschen/quelle-loeschen'
import { ermittleVorschau } from '@/lib/quelle-loeschen/vorschau'
import { supportsCapabilities, supportsVersioning } from '@/lib/storage/types'
import { BEGRUENDUNG, mitProtokoll } from '../protokoll'
import { TOOLSET_VERSION } from '../tools-info'
import { LIBRARY_ID, jsonResult, mcpUserEmail, requireLibrary, requireProvider } from '../tool-shared'
import { storageFehler } from './fehler'
import { AUSSERHALB, MITLOESCHEN, weitereFelder } from '../mitloeschen'
import { ADRESSE_ID, ADRESSE_PFAD, loeseAdresse } from './adressierung'
import { MAX_LISTINGS } from './listen'
import { geschuetzteMuster, pruefeSchreibschutz } from './schreibschutz'

export function registerStorageInfoLoeschenTools(server: McpServer): void {
  server.registerTool(
    'speicher_info',
    {
      title: 'Faehigkeiten und Grenzen dieses Speichers',
      description:
        'Selbstauskunft des Speichers hinter dieser Library: Provider, Gross-/Kleinschreibung, ' +
        'Pfad- und Groessenlimits, Papierkorb samt Aufbewahrung, Unicode-Normalisierung, ' +
        'Zeitstempel-Genauigkeit und was diese Schicht unterstuetzt. `null` heisst ausdruecklich ' +
        '„nicht sicher bekannt" — darauf NICHT bauen, sondern die Hinweise lesen. Vor Umlaut- ' +
        'oder Pfadlaengen-kritischen Aktionen zuerst hier nachsehen. Liest nur.',
      inputSchema: { libraryId: LIBRARY_ID },
    },
    async ({ libraryId }) => {
      try {
        const userEmail = mcpUserEmail()
        await requireLibrary(userEmail, libraryId)
        const provider = await requireProvider(userEmail, libraryId)

        if (!supportsCapabilities(provider)) {
          throw new Error(
            `Storage-Provider "${provider.name}" gibt keine Selbstauskunft — ` +
            'ohne sie sind Grenzen und Papierkorb unbekannt, und es wird nichts geraten.',
          )
        }
        const faehigkeiten = provider.beschreibeFaehigkeiten()

        return jsonResult({
          ...faehigkeiten,
          // Was der Provider kann, sagt der Provider. Was DIESE SCHICHT
          // daraus macht, sagt die Schicht — sonst behauptete jeder Provider
          // Werkzeuge, die es gar nicht gibt.
          unterstuetzt: {
            patch: supportsVersioning(provider),
            ifVersion: supportsVersioning(provider),
            /** Kein Provider-Delta: `aenderungen_seit` scannt. */
            delta: false,
            /** Bereichsweises Binaerlesen ist noch nicht gebaut. */
            binaer: false,
          },
          grenzen: {
            maxOrdnerListingsProAufruf: MAX_LISTINGS,
            schreibgeschuetzteMuster: geschuetzteMuster(),
          },
          toolsetVersion: TOOLSET_VERSION,
        })
      } catch (error) {
        return storageFehler(error)
      }
    },
  )

  server.registerTool(
    'loeschen',
    {
      title: 'Datei oder Ordner loeschen (SCHREIBT)',
      description:
        'Loescht eine Datei oder einen Ordner. `inPapierkorb` ist per Vorgabe true — hat der ' +
        'Speicher KEINEN Papierkorb (siehe speicher_info), bricht der Aufruf ab, statt eine ' +
        'Wiederherstellbarkeit zu behaupten, die es nicht gibt. Hartes Loeschen nur mit ' +
        'ausdruecklichem endgueltig: true. Fuer Archiv-Quellen gilt „Geloescht wird nie": dort ' +
        'gehoert quelle_verwerfen hin, das nach "zu klaeren/" verschiebt. Mit der Quelle (auch ' +
        'jeder Quelle in einem Ordner) verschwinden ihr Twin, ihr Index-Eintrag samt Vektoren und ihre ' +
        'Medien, immer endgueltig, und der Text in ihren frueheren Auftraegen (die Auftraege bleiben). Wartet ' +
        'oder laeuft noch ein Auftrag dazu, wird nichts geloescht. entfernt zaehlt, uebrig nennt, was stehen blieb. ' +
        'WEITERE SPUREN (gespeicherte Antworten, Beziehungen, Auswertungen, Einreichungen, Kommentare, Sterne, ' +
        'Protokoll-Texte) bleiben ohne mitloeschen stehen. Erst nurVorschau: true, dem Menschen die Zahlen ' +
        'zeigen und je Art fragen, dann nach Bestaetigung loeschen.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        pfad: ADRESSE_PFAD,
        id: ADRESSE_ID,
        inPapierkorb: z.boolean().optional().describe('Vorgabe true'),
        endgueltig: z.boolean().optional()
          .describe('Muss true sein, um ohne Papierkorb zu loeschen. Nicht widerrufbar.'),
        nurVorschau: z.boolean().optional().describe('true = nur zeigen, was es zu der Quelle gibt; loescht nichts'),
        mitloeschen: MITLOESCHEN,
        begruendung: BEGRUENDUNG,
      },
    },
    async ({ libraryId, pfad, id, inPapierkorb, endgueltig, nurVorschau, mitloeschen, begruendung }) => {
      try {
        return await mitProtokoll(
          { werkzeug: 'loeschen', libraryId, akteur: mcpUserEmail(), begruendung, pfad, ...(nurVorschau ? { modus: 'vorschau' as const } : {}) },
          async () => {
            const userEmail = mcpUserEmail()
            const library = await requireLibrary(userEmail, libraryId)
            const provider = await requireProvider(userEmail, libraryId)

            let adresse
            try {
              adresse = await loeseAdresse({ provider, pfad, id, erwartet: 'file' })
            } catch {
              adresse = await loeseAdresse({ provider, pfad, id, erwartet: 'folder' })
            }
            pruefeSchreibschutz(adresse.pfad, 'loeschen')
            if (nurVorschau) {
              return jsonResult({
                pfad: adresse.pfad, id: adresse.id, vorschau: await ermittleVorschau({ library, userEmail, provider, itemIds: [adresse.id] }), ausserhalb: AUSSERHALB,
              })
            }

            if (!supportsCapabilities(provider)) {
              throw new Error(
                `Storage-Provider "${provider.name}" gibt keine Selbstauskunft — ` +
                'ob geloeschtes wiederherstellbar waere, ist damit unbekannt. Nichts geloescht.',
              )
            }
            const { papierkorbVorhanden, aufbewahrungTage } = provider.beschreibeFaehigkeiten()

            if (!papierkorbVorhanden && endgueltig !== true) {
              throw new Error(
                `Dieser Speicher hat KEINEN Papierkorb — "${adresse.pfad}" waere sofort und ` +
                'unwiederbringlich weg. Nichts geloescht. Wenn das wirklich gewollt ist: ' +
                'endgueltig: true setzen. Fuer Archiv-Quellen stattdessen quelle_verwerfen ' +
                'verwenden (verschiebt nach "zu klaeren/").',
              )
            }
            if (papierkorbVorhanden && inPapierkorb === false && endgueltig !== true) {
              throw new Error(
                'inPapierkorb: false verlangt zusaetzlich endgueltig: true — ' +
                'nichts geloescht.',
              )
            }

            const spuren = await loescheQuelle({ library, userEmail, provider, itemId: adresse.id, mitloeschen })
            return jsonResult({
              pfad: adresse.pfad, id: adresse.id, typ: adresse.typ === 'folder' ? 'ordner' : 'datei',
              imPapierkorb: papierkorbVorhanden && inPapierkorb !== false,
              wiederherstellbarTage: papierkorbVorhanden ? aufbewahrungTage : null,
              hinweis: papierkorbVorhanden
                ? 'Im Papierkorb des Speichers — ueber dessen Oberflaeche wiederherstellbar. Twin, Index-Eintrag ' +
                  'und Medien kommen dabei nicht zurueck; die Quelle dann neu erschliessen.'
                : 'Endgueltig geloescht. Nicht wiederherstellbar.',
              entfernt: { twins: spuren.twins, indexEintraege: spuren.indexEintraege, medien: spuren.medien, auftraege: spuren.auftraege },
              vollstaendig: spuren.uebrig.length === 0,
              uebrig: spuren.uebrig,
              ...weitereFelder(spuren),
              hinweise: spuren.hinweise,
            })
          },
        )
      } catch (error) {
        return storageFehler(error)
      }
    },
  )
}
