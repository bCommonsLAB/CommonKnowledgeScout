/**
 * Die Datentypen des Explorer-Eintritts und der Props-Vertrag der montierbaren
 * Wurzelkomponente (ADR 0008 §4).
 *
 * Alles, was das Modul NICHT selbst kennen darf, steht unten als Slot: die
 * Anmelde-Aufforderung, die Galerie und ein optionaler Hinweis. Zusammen mit
 * `ExplorerViewer` — zwei Booleans statt eines Nutzer-Objekts — haengt das
 * Modul damit an keinem Auth-Anbieter und an keinem Next.js-Datei-Routing.
 */

import type { ReactNode } from 'react'

import type { InstanceApi } from '@ks/api-client'
import type { Character, SiteTheme, SocialContext, TargetLanguage, AntwortregelnEintrag } from '@ks/contracts'

/**
 * Was das Modul ueber den Betrachter wissen muss — mehr nicht.
 *
 * Bewusst zwei Booleans statt eines Nutzer-Objekts: Wer angemeldet IST,
 * entscheidet der Server bei jedem Request selbst (Cookie/Token). Das Modul
 * braucht nur zu wissen, ob es die Antwort schon kennt und wie sie lautet.
 */
export interface ExplorerViewer {
  /** `false`, solange der Anmeldezustand noch ermittelt wird. */
  isLoaded: boolean
  isSignedIn: boolean
}

/** Antwort von `GET /api/public/libraries/[slug]` bzw. `/api/library/explore-by-slug/[slug]`. */
export interface ExplorerLibraryPayload {
  id: string
  label: string
  slugName: string
  description?: string
  icon?: string
  requiresAuth?: boolean
  /** Besucher-Passwort fehlt noch: Die Antwort traegt nur Name, Logo und Farben fuer die Eingabeseite. */
  passwordRequired?: boolean
  /** Nur bei Member-Explore: ob die Library öffentlich geschaltet ist */
  isPublic?: boolean
  siteEnabled?: boolean
  /** ADR 0012: Sterne-Zahl auch fuer Besucher sichtbar (Knopf „Im Fokus", Welle F2) */
  starCountsPublic?: boolean
  /** Teppich der Dokumente hinter der Fragen-Sektion der Website (fehlend = false). */
  carpetEnabled?: boolean
  /** Website-Logo (Phase C2): oeffentliche URL fuer die TopNav im Site-Kontext */
  logoUrl?: string
  /** Welle S2: Design-Profil der Website-Landingpage (fehlt = Vorlage) */
  siteTheme?: SiteTheme
  /** Galerie-Texte aus den Public-Settings (leer = Standard-Texte des detailViewType) */
  gallery?: {
    headline?: string
    subtitle?: string
    description?: string
    filterDescription?: string
    menuLabel?: string
    moreLinkLabel?: string
    /** Bezeichnung eines Eintrags (09.11.2026, z. B. „Talk"/„Talks"); die Route liefert sie schon mit. */
    itemLabel?: string
    itemLabelPlural?: string
  }
  /** G5: Mitreden-Band des geführten Profils (fehlt = kein Band) */
  mitreden?: { headline?: string; text?: string; buttonLabel?: string; href?: string }
  exploreContext?: ExplorerContext
  /** BR8: Wir-Raum ueber den Link — nur die Website-Seiten (Antwort der oeffentlichen Route). */
  nurWebsite?: boolean
  chat?: {
    gallery?: {
      detailViewType?: 'book' | 'session'
      facets?: Array<{
        metaKey: string
        label?: string
        type?: 'string' | 'number' | 'boolean' | 'string[]' | 'date' | 'integer-range'
        multi?: boolean
        visible?: boolean
        buckets?: Array<{ label: string; min: number; max: number }>
      }>
    }
    placeholder?: string
    maxChars?: number
    maxCharsWarningMessage?: string
    footerText?: string
    companyLink?: string
    targetLanguage?: TargetLanguage
    character?: Character[]
    socialContext?: SocialContext
    genderInclusive?: boolean
    /** Chat-Modell der Library: Vorgabe fuer Fragen */
    models?: { chat?: string }
    /**
     * Benannte Regelsaetze (01.12.2026): Die Fragen-Sektion liest daraus die Bezeichnungen fuer die
     * Auswahl „Art der Antwort" (`antwortArtenAus`); die oeffentliche Route liefert `chat` als Ganzes.
     */
    antwortregelnVarianten?: Record<string, AntwortregelnEintrag>
    userPreferences?: {
      targetLanguage?: TargetLanguage
      character?: Character[]
      socialContext?: SocialContext
      genderInclusive?: boolean
    }
  }
}

/**
 * Aus welcher Sicht die Library geladen wurde: `public` fuer anonyme und
 * fremde Besucher, `member` fuer angemeldete Teilnehmende (Owner, Co-Creators,
 * Leserinnen), `link` (BR8) fuer Besucher eines Wir-Raums ohne Teilnahme, deren
 * Website ueber den Link sichtbar ist — sie sehen nur die Seiten.
 */
export type ExplorerContext = 'public' | 'member' | 'link'

/** Ergebnis von `GET /api/libraries/[id]/access-check`. */
export interface ExplorerAccessStatus {
  hasAccess: boolean
  status?: 'pending' | 'approved' | 'rejected'
  requiresAuth?: boolean
  message?: string
  rateLimited?: boolean
}

export interface ExplorerRootProps {
  /** Welche Library gezeigt wird. Kommt NICHT aus dem Datei-Routing. */
  slug: string
  viewer: ExplorerViewer
  /**
   * Gegen welche Instanz das Modul spricht (M5): in der Voll-App
   * `SAME_ORIGIN_API`, im Embed die zentrale Instanz. Dieselbe, die die
   * Galerie ueber ihren Gastgeber bekommt.
   */
  instanz: InstanceApi
  /**
   * Die Galerie. Sie liegt bis zu ihrer eigenen Welle in der Anwendung
   * (1.319 Zeilen mit 38 App-Importen) und wird deshalb hereingereicht.
   */
  renderGallery: (opts: { libraryId: string; showSiteTab: boolean }) => ReactNode
  /**
   * Was zu zeigen ist, wenn Anmeldung noetig ist. Die Anwendung baut daraus
   * ihren Clerk-Button; das Modul kennt keinen Auth-Anbieter. Die Rueckkehr-URL
   * baut die Anwendung selbst — sie kennt ihre Routen.
   */
  renderSignInPrompt: (opts: { slug: string }) => ReactNode
  /**
   * BR8: nur die Website-Seiten (Kontext `link`) — ohne Galerie, Tabs und Story-Modus.
   * Fehlt der Slot (Embed), laedt der Explorer keine Link-Sicht: „nicht gefunden“ (ADR 0008).
   */
  renderSiteOnly?: (opts: { libraryId: string }) => ReactNode
  /** Optionaler Hinweis unter dem Kopf (heute: die Verifikations-Warnung). */
  renderNotice?: (opts: { libraryId: string }) => ReactNode
  /**
   * Die Anwendung zeigt den Namen der Library auf dem Telefon in ihrer Navigation (Owner 24.11.2026):
   * Der Kopfstreifen laesst ihn unter `sm` dann weg (fuer Vorleser bleibt die Ueberschrift). Ohne
   * Angabe — z. B. eingebettet, ohne eigene Navigation — steht der Name wie bisher im Kopf.
   */
  titelInNavigation?: boolean
}
