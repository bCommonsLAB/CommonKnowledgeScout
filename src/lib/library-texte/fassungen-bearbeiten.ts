/**
 * @fileoverview Fassungen aller Besucher-Texte einer Library lesen und setzen (ADR 0013).
 *
 * @description
 * Grundlage des Bereichs „Sprachfassungen" in Einstellungen → Veröffentlichung:
 * eine Zeile je Text (Ort, Grundtext, Fassung der gewählten Sprache) und ein
 * Schreibweg, der NUR Fassungen ändert — Grundtexte, Schalter und alle übrigen
 * Felder bleiben, wie sie sind. `''` löscht eine Fassung. Ein unbekannter Ort
 * wird abgewiesen, nicht ignoriert. Geprüft wird wie bei Formular und Brücke.
 *
 * @module library-texte
 */

import type { LibraryChatConfig } from '@ks/contracts'
import type { Locale } from '@ks/i18n'
import type { Library } from '@/types/library'
import { validierePublicPublishing, type PublicPublishing } from '@/lib/services/public-publishing-validation'
import { formatiereChatKonfigurationFehler, validiereChatKonfiguration } from '@/lib/services/chat-config-validation'
import { planeLibraryTexte } from './texte-planen'

export interface FassungZeile {
  ort: string
  text: string
  fassung: string
}

/** Alle Texte der Library mit der Fassung von `sprache`. */
export function fassungenSicht(library: Library, sprache: Locale): FassungZeile[] {
  return planeLibraryTexte(library.config?.publicPublishing, library.config?.chat, sprache)
    .map(({ ort, text, fassung }) => ({ ort, text, fassung }))
}

export interface FassungenErgebnis {
  publicPublishing: PublicPublishing | undefined
  chat: LibraryChatConfig | undefined
  geaendert: string[]
}

/** Wendet `eingabe` (Ort → Fassung, `''` löscht) auf Kopien an und prüft das Ergebnis. */
export function wendeFassungenAn(library: Library, sprache: Locale, eingabe: Record<string, string>): FassungenErgebnis {
  const pub = structuredClone(library.config?.publicPublishing)
  const chat = structuredClone(library.config?.chat)
  const eintraege = new Map(planeLibraryTexte(pub, chat, sprache).map((e) => [e.ort, e]))
  const unbekannt = Object.keys(eingabe).filter((ort) => !eintraege.has(ort))
  if (unbekannt.length > 0) {
    throw new Error(`Unbekannter Ort (kein Text mit Grundfassung): ${unbekannt.join(', ')}`)
  }
  const geaendert: string[] = []
  for (const [ort, wert] of Object.entries(eingabe)) {
    const eintrag = eintraege.get(ort)!
    const neu = wert.trim()
    if (neu === eintrag.fassung.trim()) continue
    if (neu === '') eintrag.loesche()
    else eintrag.setze(neu)
    geaendert.push(ort)
  }
  if (pub) {
    const verletzung = validierePublicPublishing(pub)
    if (verletzung) throw new Error(verletzung)
  }
  if (chat) {
    const pruefung = validiereChatKonfiguration(chat)
    if (!pruefung.ok) throw new Error(formatiereChatKonfigurationFehler(pruefung.fehler))
  }
  return { publicPublishing: pub, chat, geaendert }
}
