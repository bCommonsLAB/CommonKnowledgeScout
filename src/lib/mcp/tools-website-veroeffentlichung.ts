/**
 * @fileoverview MCP-Werkzeuge: `veroeffentlichung_lesen`, `veroeffentlichung_setzen` (B4).
 *
 * @description
 * Station 5 des Website-Wegs: `publicPublishing` der Library lesen und
 * setzen — mit derselben Validierung und demselben Merge wie das Formular
 * (`public-publishing-validation.ts`). Nur genannte Felder aendern sich;
 * die Text-Gruppen `gallery` und `story` feldweise (`''` = Standardtext).
 * `apiKey` wird nie gesetzt und nur maskiert gelesen. `isPublic: true` ist
 * die eine Aktion mit Aussenwirkung; die Antwort sagt das ausdruecklich.
 *
 * @module mcp
 */

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { LibraryService } from '@/lib/services/library-service'
import { SITE_THEME_SCHEMA } from '@ks/module-website'
import {
  geaenderteFelder, mergePublicPublishing, validierePublicPublishing, type PublicPublishing,
} from '@/lib/services/public-publishing-validation'
import { invalidateLibraryContextCache } from '@/lib/chat/loader'
import { FASSUNGEN_SCHEMA } from '@/lib/services/public-publishing-fassungen'
import { BEGRUENDUNG, mitProtokoll } from './protokoll'
import { LIBRARY_ID, errorResult, jsonResult, mcpUserEmail, requireLibrary } from './tool-shared'
import { libraryDateiNachSpeichern } from '@/lib/library/library-datei-nachziehen'
import { pruefeFreigabeEingabe, setzeWebsiteFreigabe } from '@/lib/library-access/website-freigabe'
import { linkSichtText, linkSichtWirkung } from '@/lib/website/link-sicht'

const TEXT = z.string().max(2000)
const GALLERY = z.object({
  headline: TEXT.optional(), subtitle: TEXT.optional(), description: TEXT.optional(),
  filterDescription: TEXT.optional(), menuLabel: z.string().max(60).optional(), moreLinkLabel: z.string().max(60).optional(),
  // Bezeichnung der Eintraege (Owner 09.11.2026): Einzahl/Mehrzahl; '' = heutige Texte. Fassungen je Sprache: `fassungen`.
  itemLabel: z.string().max(40).optional(), itemLabelPlural: z.string().max(40).optional(),
}).strict()
const STORY = z.object({
  headline: TEXT.optional(), subtitle: TEXT.optional(), intro: TEXT.optional(),
  topicsTitle: TEXT.optional(), topicsIntro: TEXT.optional(),
}).strict()
const MITREDEN = z.object({
  headline: TEXT.optional(), text: TEXT.optional(), buttonLabel: z.string().max(60).optional(),
  href: z.string().max(1000).optional(),
}).strict()

/** Sicht auf die Einstellungen ohne Geheimnis (CLAUDE.md: Token-Status statt Token-Wert). Auch fuer konfiguration_lesen (Welle D). */
export function veroeffentlichungSicht(pub: PublicPublishing | undefined) {
  const slug = pub?.slugName?.trim() || null
  return {
    isPublic: pub?.isPublic === true,
    slugName: slug,
    publicName: pub?.publicName ?? null,
    description: pub?.description ?? null,
    // ADR 0014: Fassungen von publicName/description; die der Gruppen stehen in gallery/story/mitreden.localized
    localized: pub?.localized ?? null,
    icon: pub?.icon ?? null,
    showOnHomepage: pub?.showOnHomepage ?? true,
    requiresAuth: pub?.requiresAuth === true,
    // Besucher-Passwort: nur ob, nie der Pruefwert; `true` ohne gesetztes Passwort = fuer Besucher gesperrt
    passwordProtected: pub?.passwordProtected === true,
    passwortGesetzt: Boolean(pub?.passwordHash),
    backgroundImageUrl: pub?.backgroundImageUrl ?? null,
    logoUrl: pub?.logoUrl ?? null,
    gallery: pub?.gallery ?? null,
    story: pub?.story ?? null,
    mitreden: pub?.mitreden ?? null,
    siteEnabled: pub?.siteEnabled === true,
    siteTheme: pub?.siteTheme ?? null,
    starCountsPublic: pub?.starCountsPublic === true,
    carpetEnabled: pub?.carpetEnabled === true,
    // BR8: Website eines Wir-Raums ueber den Link; `siteLinkSicht` sagt, ob und wie der Schalter wirkt.
    siteLinkVisible: pub?.siteLinkVisible === true,
    siteLinkSicht: { wirkung: linkSichtWirkung(pub), text: linkSichtText(linkSichtWirkung(pub)) },
    apiKeyGesetzt: Boolean(pub?.apiKey),
    adresse: slug ? `/explore/${slug}` : null,
    domainZuordnung: process.env.PUBLIC_DOMAIN_LIBRARY_MAP ? 'im Deployment konfiguriert (Wert nicht lesbar)' : 'keine',
  }
}

export function registerWebsiteVeroeffentlichungTools(server: McpServer): void {
  server.registerTool(
    'veroeffentlichung_lesen',
    {
      title: 'Veroeffentlichungs-Einstellungen lesen (liest nur)',
      description:
        'Liest publicPublishing der Library: isPublic, Slug, oeffentlicher Name, Beschreibung, Icon, ' +
        'showOnHomepage, requiresAuth, Logo- und Hintergrundbild-URL, Galerie-Texte, Story-Texte (story), Mitreden-Band (mitreden), siteEnabled, ' +
        'das Design-Profil siteTheme (null = Vorlage), starCountsPublic (Sterne-Zahl anonym sichtbar), ' +
        'passwordProtected (Besucher brauchen ein Passwort; gesetzt wird es nur im Formular der App), ' +
        'ob ein API-Schluessel gesetzt ist (nie sein Wert) ' +
        'und die Adresse /explore/<slug>. Liest nur.',
      inputSchema: { libraryId: LIBRARY_ID },
    },
    async ({ libraryId }) => {
      try {
        const library = await requireLibrary(mcpUserEmail(), libraryId)
        return jsonResult(veroeffentlichungSicht(library.config?.publicPublishing))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  server.registerTool(
    'veroeffentlichung_setzen',
    {
      title: 'Veroeffentlichungs-Einstellungen setzen (SCHREIBT)',
      description:
        'Setzt Felder von publicPublishing mit derselben Validierung wie das Formular Einstellungen → ' +
        'Veroeffentlichung: Slug (Kleinbuchstaben, Zahlen, Bindestriche, ab 3 Zeichen, eindeutig), ' +
        'oeffentlicher Name ab 3, Beschreibung ab 10 Zeichen, sobald isPublic true ist; requiresAuth und ' +
        'showOnHomepage=false nur bei isPublic. Nur genannte Felder aendern sich; leere URL-Felder ' +
        'loeschen den Wert. gallery und story sind Text-Gruppen, feldweise gesetzt; ein leerer String ' +
        'heisst Standardtext. story: headline (Titel der Erklaerung im Story-Kopf), intro (Erklaerungstext ' +
        'im Story-Kopf), topicsTitle und topicsIntro (Texte ueber den Themenkarten), subtitle (gespeichert, ' +
        'derzeit nicht angezeigt). isPublic: true macht die Inhalte anonym lesbar — das ist die eine Aktion mit ' +
        'Aussenwirkung. siteTheme (Welle S2) ist das Design-Profil der Website: fontHeading/fontBody aus ' +
        'geist|newsreader|plus-jakarta, accent/accentHover/accentText als #rrggbb, buttonShape pill|rounded, ' +
        'surfaces je Flaeche (default, light, dark, brand, linen, mint, dark-green, neutral) mit bg, text, ' +
        'heading, paragraph, kicker als #rrggbb; nur genannte Flaechen weichen von der Vorlage ab, das ' +
        'Profil ersetzt das gespeicherte als Ganzes, siteThemeLoeschen: true loescht es. Ungueltige Werte werden abgewiesen. ' +
        'starCountsPublic: true (ADR 0012) zeigt Besuchern die ZAHL der Sterne je Eintrag und gibt sort=stars und ' +
        'starred=<k> in der Galerie frei; die Namen der Bewertenden bleiben Mitgliedern vorbehalten, bewerten koennen ' +
        'weiterhin nur Mitglieder. ' +
        'carpetEnabled: true legt hinter die Fragen-Sektion der Website (layout=story) den Teppich der Dokumente — jedes ' +
        'Dokument als Punkt an seinem festen Platz; die Plaetze rechnet teppich_berechnen. Vorgabe false. ' +
        'siteLinkVisible (BR8): true zeigt bei NICHT oeffentlicher Library mit siteEnabled die Seiten der Website jedem, der ' +
        'den Link kennt, auch ohne Konto (nicht gelistet, noindex); Galerie, Dokumente und Fragen bleiben den Teilnehmenden. Vorgabe false. ' +
        'fassungen (ADR 0014): Texte je Oberflaechensprache (en, de, it, fr, es) als { <sprache>: { publicName, description, ' +
        'gallery: {…}, story: {…}, mitreden: { headline, text, buttonLabel } } } — dieselben Felder wie oben, href nicht; ' +
        'feldweise, "" loescht die Fassung eines Feldes (dann gilt der Grundtext). Besucher sehen die Fassung ihrer Sprache, ' +
        'sonst den Grundtext. Gelesen werden sie als localized der jeweiligen Gruppe. ' +
        'Ein Besucher-Passwort setzt oder entfernt nur das Formular Einstellungen → Veroeffentlichung, nie die Bruecke; ' +
        'solange es an ist, werden showOnHomepage: true und requiresAuth: true abgewiesen. ' +
        'Der Owner setzt alles; Co-Creators setzen siteEnabled, siteLinkVisible und slugName, solange er leer ist — jedes andere Feld wird ' +
        'abgelehnt und nichts gespeichert. Wird die Website dadurch fuer Fremde sichtbar, bekommt der Owner eine Mail. ' +
        'Kein API-Schluessel ueber die Bruecke. Nur nach Bestaetigung durch den Menschen.',
      inputSchema: {
        libraryId: LIBRARY_ID,
        isPublic: z.boolean().optional(),
        slugName: z.string().max(80).optional(),
        publicName: z.string().max(200).optional(),
        description: TEXT.optional(),
        icon: z.string().max(60).optional().describe('Icon-Name; "" oder "none" loescht'),
        showOnHomepage: z.boolean().optional(),
        requiresAuth: z.boolean().optional(),
        backgroundImageUrl: z.string().max(1000).optional().describe('anonym lesbare URL; "" loescht'),
        logoUrl: z.string().max(1000).optional().describe('anonym lesbare URL; "" loescht'),
        gallery: GALLERY.optional().describe('Galerie-Texte feldweise; leerer String = Standardtext'),
        story: STORY.optional().describe('Story-Texte feldweise; leerer String = Standardtext'),
        mitreden: MITREDEN.optional().describe(
          'G5 Mitreden-Band im gefuehrten Galerie-Profil, feldweise: headline, text, buttonLabel (leer = „Mitreden"), ' +
          'href ("/…" oder "https://…"); ohne headline oder href zeigt die Galerie kein Band; leerer String = Feld leer'),
        siteEnabled: z.boolean().optional().describe('true = /explore/<slug> zeigt die Website statt der Galerie'),
        siteTheme: SITE_THEME_SCHEMA.optional()
          .describe('Design-Profil als OBJEKT (kein JSON-Text); ersetzt das gespeicherte Profil als Ganzes; weglassen = unveraendert'),
        siteThemeLoeschen: z.boolean().optional().describe('true = Design-Profil loeschen, die Website rendert wieder die Vorlage'),
        starCountsPublic: z.boolean().optional().describe('true = Sterne-Zahl auch fuer Besucher sichtbar (Namen nie); sort=stars und starred=<k> oeffentlich'),
        carpetEnabled: z.boolean().optional().describe('true = Teppich der Dokumente hinter der Fragen-Sektion der Website; false oder fehlend = kein Hintergrund'),
        siteLinkVisible: z.boolean().optional().describe('BR8: true = Website-Seiten eines nicht oeffentlichen Raums ueber den Link sichtbar (ohne Konto); Vorgabe false'),
        fassungen: FASSUNGEN_SCHEMA.optional()
          .describe('Fassungen je Sprache { fr: { publicName?, description?, gallery?, story?, mitreden? } }; "" loescht eine Fassung'),
        begruendung: BEGRUENDUNG,
      },
    },
    async ({ libraryId, begruendung, siteThemeLoeschen, ...rest }) => {
      // S2: `siteThemeLoeschen` wird zu `null` (loeschen); sonst gilt das Objekt oder `undefined` (unveraendert).
      const eingabe = { ...rest, siteTheme: siteThemeLoeschen ? null : rest.siteTheme }
      try {
        return await mitProtokoll(
          { werkzeug: 'veroeffentlichung_setzen', libraryId, akteur: mcpUserEmail(), begruendung },
          async () => {
            const userEmail = mcpUserEmail()
            const service = LibraryService.getInstance()
            if (!(await service.isOwner(userEmail, libraryId))) {
              // Teil B (25.12.2026): Co-Creators geben die Website frei, mehr nicht — die Pruefung je Feld macht der Dienst.
              const genannt = Object.fromEntries(Object.entries(eingabe).filter(([, wert]) => wert !== undefined))
              const frei = await setzeWebsiteFreigabe({ userEmail, libraryId, eingabe: pruefeFreigabeEingabe(genannt) })
              return jsonResult({
                geaendert: frei.geaendert, libraryDatei: frei.libraryDatei,
                veroeffentlichung: veroeffentlichungSicht(frei.publicPublishing),
                hinweis: frei.geaendert.length === 0 ? 'Nichts geaendert' : `${frei.stand.wirkung} Wird etwas fuer Fremde sichtbar, bekommt der Owner eine Mail.`,
              })
            }
            const library = await requireLibrary(userEmail, libraryId)
            const alt = library.config?.publicPublishing
            // S2: ein ungueltiges siteTheme wirft schon im Merge (validiereSiteTheme) — laut, mit Feldname.
            const neu = mergePublicPublishing(alt, eingabe, library.label)
            const verletzung = validierePublicPublishing(neu)
            if (verletzung) throw new Error(verletzung)
            if (neu.isPublic && neu.slugName && (neu.slugName !== alt?.slugName || !alt?.isPublic)) {
              const andere = await service.getPublicLibraryBySlug(neu.slugName)
              if (andere && andere.id !== libraryId) throw new Error(`Slug "${neu.slugName}" ist bereits vergeben`)
            }
            const geaendert = geaenderteFelder(alt, neu)
            if (geaendert.length === 0) {
              return jsonResult({ geaendert: [], veroeffentlichung: veroeffentlichungSicht(alt), hinweis: 'Nichts geaendert' })
            }
            const ok = await service.updateLibrary(userEmail, {
              ...library, config: { ...library.config, publicPublishing: neu },
            })
            if (!ok) throw new Error('Library konnte nicht gespeichert werden')
            invalidateLibraryContextCache(libraryId)
            return jsonResult({
              geaendert,
              libraryDatei: await libraryDateiNachSpeichern(userEmail, libraryId),
              veroeffentlichung: veroeffentlichungSicht(neu),
              hinweis: neu.isPublic && !alt?.isPublic ? 'Die Library ist jetzt OEFFENTLICH: Galerie und Dokumente sind anonym lesbar.'
                : geaendert.includes('siteLinkVisible') ? linkSichtText(linkSichtWirkung(neu)) : null,
            })
          },
        )
      } catch (error) {
        return errorResult(error)
      }
    },
  )
}
