/**
 * @fileoverview Die Liste der Fern-Aufrufe (Welle O4, H2, H3).
 *
 * Jeder Eintrag nennt sein Recht (`fern-eintrag.ts`). H2 bringt die
 * lesenden Domaenen einer Library: Library-Steckbrief, Index (Galerie,
 * Facetten, Detail), Twin-Index, Vorlagen, Modelle, Chats mit Fragen, Sterne.
 * H3 bringt die schreibenden: Sterne setzen, Chats und Fragen ablegen
 * (Eigenes), Twin-Index, Index mit Vektoren und Verbrauch (Mitgestalten).
 * H4 bringt die Auftraege einer Library: eigene lesen (Lesen), abbrechen
 * und neu einreihen (Mitgestalten). Neue Auftraege legt die Leitung nicht an.
 * T2 bringt `secretary.ticket` (Mitgestalten): ein kurzlebiges Ticket, mit dem
 * das Geraet den Secretary ruft, ohne dessen Schluessel zu kennen.
 * H3b bringt `vorlagen.legeAn`, `.aendere`, `.loesche` (Mitgestalten): den
 * Eintrag der Vorlage; die Datei schreibt der Helfer in seinen Ordner.
 * H4b-2 bringt `medien.bildHochladen` (Mitgestalten): ein Bild einer
 * oeffentlichen Datei in die Medienablage der Web-Instanz; den Pfad setzt sie.
 * H4b-4 bringt `index.statusSpiegeln` (Mitgestalten): den Veroeffentlichungs-
 * Status der Abschnitte aus dem gespeicherten Meta-Dokument (E17 a).
 */
import 'server-only'
import type { FernEintrag } from './fern-eintrag'
import { FERN_LESEN_AUFTRAEGE } from './fern-lesen-auftraege'
import { FERN_LESEN_CHATS } from './fern-lesen-chats'
import { FERN_LESEN_INDEX } from './fern-lesen-index'
import { FERN_LESEN_LIBRARY } from './fern-lesen-library'
import { FERN_LESEN_STERNE } from './fern-lesen-sterne'
import { FERN_LESEN_TWINS } from './fern-lesen-twins'
import { FERN_MEDIEN_BILD } from './fern-medien-bild'
import { FERN_LESEN_VORLAGEN } from './fern-lesen-vorlagen'
import { FERN_SCHREIBEN_AUFTRAEGE } from './fern-schreiben-auftraege'
import { FERN_SCHREIBEN_CHATS } from './fern-schreiben-chats'
import { FERN_SCHREIBEN_INDEX } from './fern-schreiben-index'
import { FERN_SCHREIBEN_STERNE } from './fern-schreiben-sterne'
import { FERN_SCHREIBEN_TWINS } from './fern-schreiben-twins'
import { FERN_SCHREIBEN_VORLAGEN } from './fern-schreiben-vorlagen'
import { FERN_SCHREIBEN_VERBRAUCH } from './fern-schreiben-verbrauch'
import { FERN_SECRETARY_TICKET } from './fern-secretary-ticket'
import { geraetWiderrufen } from './geraete-schluessel-service'
import { librariesDerPerson } from './libraries-der-person'

const O4: Record<string, FernEintrag> = {
  'libraries.meine': { recht: 'person', ausfuehren: async ({ person }) => ({ libraries: await librariesDerPerson(person.userEmail) }) },
  'geraet.trennen': { recht: 'geraet', ausfuehren: async ({ person }) => ({ getrennt: await geraetWiderrufen(person.userEmail, person.kennung) }) },
}

const TABELLEN: Array<Record<string, FernEintrag>> = [
  O4, FERN_LESEN_LIBRARY, FERN_LESEN_INDEX, FERN_LESEN_TWINS, FERN_LESEN_VORLAGEN, FERN_LESEN_CHATS, FERN_LESEN_STERNE,
  FERN_SCHREIBEN_STERNE, FERN_SCHREIBEN_CHATS, FERN_SCHREIBEN_TWINS, FERN_SCHREIBEN_INDEX, FERN_SCHREIBEN_VERBRAUCH,
  FERN_LESEN_AUFTRAEGE, FERN_SCHREIBEN_AUFTRAEGE, FERN_SECRETARY_TICKET, FERN_SCHREIBEN_VORLAGEN,
  FERN_MEDIEN_BILD,
]

function zusammenfuehren(): ReadonlyMap<string, FernEintrag> {
  const alle = new Map<string, FernEintrag>()
  for (const tabelle of TABELLEN) {
    for (const [name, eintrag] of Object.entries(tabelle)) {
      if (alle.has(name)) throw new Error(`Fern-Aufruf doppelt eingetragen: ${name}`)
      alle.set(name, eintrag)
    }
  }
  return alle
}

/** Die Aufrufe, die ein Geraet machen darf. Alles andere ist 400. */
export const FERN_AUFRUFE: ReadonlyMap<string, FernEintrag> = zusammenfuehren()
