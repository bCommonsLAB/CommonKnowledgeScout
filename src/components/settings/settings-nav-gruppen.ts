/**
 * Die Räume der Einstellungen und ihre Einträge (Konzept: docs/settings-ux/README.md §2 und §5).
 * Jede Gruppe trägt einen Erklärtext für Anwender ohne Technik-Wissen. Aus
 * `src/app/settings/layout.tsx` herausgezogen (Welle K6), damit das Layout klein bleibt.
 */

import type { AuthCapabilities } from "@/lib/auth/capabilities"
import type { SidebarNavGroup, SidebarNavItem } from "./sidebar-nav"

// Übersichts-Link oberhalb der Raum-Gruppe
export const overviewItems: SidebarNavItem[] = [{ title: "← Übersicht", href: "/settings" }]

const sidebarGroups: SidebarNavGroup[] = [
  {
    id: "mespace",
    title: "meSpace · Meine Bibliothek",
    description: "Aufbauen & gestalten — gegliedert wie die App: Archiv, Explore, Story.",
    items: [
      { title: "Library", href: "/settings/general" },
      { title: "Archive", href: "/settings/archive" },
      { title: "Explore", href: "/settings/explore" },
      { title: "Story", href: "/settings/story" },
      // Verwaltungssicht auf die gespeicherten Antworten (verwerfen statt loeschen).
      { title: "Fragen & Antworten", href: "/settings/story/fragen" },
      {
        // Zweite Ebene (Plan speicher-verbindungen-und-library-anlage, Teil B):
        // sieben Unterseiten statt einer endlosen Seite; /settings/advanced
        // leitet auf die erste weiter.
        title: "Erweitert",
        href: "/settings/advanced",
        children: [
          { title: "Suche & KI", href: "/settings/advanced/suche-ki" },
          { title: "Speicher & Twins", href: "/settings/advanced/speicher-twins" },
          { title: "Verarbeitung", href: "/settings/advanced/verarbeitung" },
          { title: "Extraktion", href: "/settings/advanced/extraktion" },
          { title: "DIVA", href: "/settings/advanced/diva" },
          { title: "Agentensicht", href: "/settings/advanced/agentensicht" },
          { title: "Wartung", href: "/settings/advanced/wartung" },
        ],
      },
    ],
  },
  {
    id: "wespace",
    title: "weSpace · Gemeinsam arbeiten",
    description: "Die Bibliothek mit vertrauten Personen teilen und Rollen vergeben.",
    items: [{ title: "Personen", href: "/settings/public/members" }],
  },
  {
    id: "account",
    title: "Mein Konto",
    description: "Gilt für dich als Person — unabhängig von der ausgewählten Bibliothek.",
    items: [
      { title: "Mein Zugang", href: "/settings/account" },
      { title: "Speicher-Verbindungen", href: "/settings/account/storage-connections" },
      { title: "Verbundene Geräte", href: "/settings/account/geraete" },
    ],
  },
  {
    // Welle O4: nur in einer Instanz, die sich verbinden kann (Desktop-App).
    id: "verbindung",
    title: "Verbindung",
    description: "Diese App zusätzlich mit einer Web-Instanz verbinden, an der du mitarbeitest.",
    items: [{ title: "Web-Instanz", href: "/settings/verbindung" }],
  },
  {
    id: "usspace",
    title: "usSpace · Veröffentlichen",
    description: "Die Bibliothek öffentlich machen und den Zugang steuern.",
    items: [
      { title: "Öffentlicher Auftritt", href: "/settings/public" },
      { title: "Zugriffsanfragen", href: "/settings/public/access-requests" },
    ],
  },
]

// Nur fuer den Admin der Plattform (KS_ADMIN_EMAIL): globale Modell-Liste, Kosten aller Libraries (K7), Kostenbelege (K6).
const adminItems: SidebarNavItem[] = [
  { title: "Sprachmodelle", href: "/settings/account/sprachmodelle" },
  { title: "Kosten", href: "/settings/account/kosten" },
  { title: "Belege", href: "/settings/account/kosten/belege" },
]

/**
 * Raeume, die mehrere Nutzer voraussetzen (Welle O3): Personen teilen,
 * Veroeffentlichen, das eigene Konto (MCP-Schluessel, Zugaenge, Video-Anmeldung).
 * Ohne die Faehigkeit `multipleUsers` (Desktop) blenden Seitenleiste und
 * Uebersicht sie aus; die Middleware weist ihre Pfade ab.
 */
export const RAEUME_MIT_MEHREREN_NUTZERN: ReadonlySet<string> = new Set(["wespace", "usspace", "account"])

/** Raeume, die nur eine Instanz zeigt, die sich mit einer Web-Instanz verbinden kann (Welle O4). */
export const RAEUME_NUR_ZUM_VERBINDEN: ReadonlySet<string> = new Set(["verbindung"])

/** Ob ein Raum (Seitenleiste oder Karte der Uebersicht) zu den Faehigkeiten passt. */
export function raumSichtbar(id: string, faehigkeiten: Readonly<AuthCapabilities>): boolean {
  if (RAEUME_MIT_MEHREREN_NUTZERN.has(id)) return faehigkeiten.multipleUsers
  if (RAEUME_NUR_ZUM_VERBINDEN.has(id)) return faehigkeiten.webInstanzVerbinden
  return true
}

/**
 * Haengt die Admin-Eintraege an „Mein Konto", wenn die Person Admin ist;
 * ohne mehrere Nutzer bleibt der eigene Raum, mit Verbinden die Verbindung.
 */
export function gruppenFuer(istAdmin: boolean, faehigkeiten: Readonly<AuthCapabilities>): SidebarNavGroup[] {
  const sichtbar = sidebarGroups.filter(g => raumSichtbar(g.id, faehigkeiten))
  if (!istAdmin) return sichtbar
  return sichtbar.map(g => (g.id === "account" ? { ...g, items: [...g.items, ...adminItems] } : g))
}

// E7 (Welle 3-IV-UX-4): Moderatoren einer fremden Bibliothek sehen statt
// ALLER Owner-Tabs nur ihren Verwaltungsbereich (Anfragen + Leser einladen).
// Die Personen-Seite bleibt Owner-only (members-API liefert Moderatoren 403).
export const moderatorGroup: SidebarNavGroup = {
  id: "moderation",
  title: "Moderation",
  description: "Zugriffsanfragen dieser Bibliothek verwalten und Leser einladen.",
  items: [
    // „Fragen & Antworten“ gehoert seit der Sicherheitswelle 20.12.2026 zum
    // Mitgestalten (Owner, Co-Creators; Route prueft isCoCreatorOrOwner), nicht
    // mehr zur Moderation.
    { title: "Zugriffsanfragen", href: "/settings/public/access-requests" },
  ],
}

/** 25.12.2026: Was Co-Creators an der Tuer des Raums tun — ohne die uebrigen Owner-Einstellungen. */
export const mitgestaltenGroup: SidebarNavGroup = {
  id: "mitgestalten",
  title: "Mitgestalten",
  description: "Die Website freigeben und entscheiden, wer hereinkommt.",
  items: [
    { title: "Website freigeben", href: "/settings/website" },
    { title: "Zugriffsanfragen", href: "/settings/public/access-requests" },
  ],
}

/**
 * Vorhaben 5, BR6: Seiten fuer die Prozessbegleitung (Co-Creator mit Zusatz,
 * Rolle vom Server: `accessRole` + `prozessbegleitung` aus GET /api/libraries).
 * Nur Begleiten (Stufe `einrichten`): Galerie, Chat-Regeln, Suche, Extraktion,
 * DIVA, Agentensicht; dazu „Fragen & Antworten“ (Mitreden). Library-Grundlagen,
 * Speicher, Verarbeitung (Secretary-Zugang), Wartung und Veroeffentlichen
 * bleiben beim Owner; „Personen“ zeigt Begleitenden nur den Begleit-Schalter — diese Seiten zeigen einen gesperrten
 * Hinweis. Die Routen pruefen selbst (`darfEinrichten`, `einrichten-felder.ts`).
 */
export const begleitungGroup: SidebarNavGroup = {
  id: "begleitung",
  title: "Prozessbegleitung",
  description: "Den Rahmen halten: Themen, Regeln, Vorlagen und Suche — damit alle gut miteinander reden können.",
  items: [
    { title: "Explore", href: "/settings/explore" },
    { title: "Story", href: "/settings/story" },
    { title: "Fragen & Antworten", href: "/settings/story/fragen" },
    // Owner-Entscheid 21.12.2026: nur der Schalter „begleitet das Gespräch“, keine Verwaltung.
    { title: "Personen", href: "/settings/public/members" },
    ...mitgestaltenGroup.items,
    {
      title: "Erweitert",
      href: "/settings/advanced/suche-ki",
      children: [
        { title: "Suche & KI", href: "/settings/advanced/suche-ki" },
        { title: "Extraktion", href: "/settings/advanced/extraktion" },
        { title: "DIVA", href: "/settings/advanced/diva" },
        { title: "Agentensicht", href: "/settings/advanced/agentensicht" },
      ],
    },
  ],
}

/** Darf die Prozessbegleitung diese Einstellungsseite bearbeiten? Persoenliche Seiten („Mein Konto“) immer. */
export function seiteFuerBegleitung(pathname: string): boolean {
  if (pathname === "/settings" || pathname === "/settings/account" || pathname.startsWith("/settings/account/")) return true
  const erlaubt = (items: SidebarNavItem[]): boolean =>
    items.some(i => i.href === pathname || erlaubt(i.children ?? []))
  return erlaubt(begleitungGroup.items)
}
