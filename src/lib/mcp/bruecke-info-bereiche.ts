/**
 * @fileoverview Bereiche in `bruecke_info` (Vorhaben 5, Welle BR2).
 *
 * Damit ein Agent der Anwenderin sagen kann „dafuer fehlt das Kaestchen
 * ‚Veroeffentlichen‘“, statt raetselhaft zu scheitern: aktive Bereiche,
 * fehlende Bereiche mit Grund und welche Werkzeuge dort liegen. Texte aus
 * `werkzeug-bereiche.ts` (eine Quelle mit der Seite „Mein Zugang“).
 */
import { currentMcpBereiche } from './request-context'
import { BEREICHE, type BereichId, type BereichText } from './werkzeug-bereiche'
import { WERKZEUG_RECHTE } from './werkzeug-rechte'

/** Werkzeugnamen eines Bereichs, in Tabellen-Reihenfolge. */
export function werkzeugeImBereich(id: BereichId): string[] {
  return [...WERKZEUG_RECHTE].filter(([, e]) => e.bereich === id).map(([name]) => name)
}

const kurz = (b: BereichText) => ({ id: b.id, titel: b.titel, darf: b.darf, schlimmstenfalls: b.schlimmstenfalls })

/** Grund, warum ein Bereich fehlt. */
function grund(b: BereichText, amSchluessel: readonly BereichId[]): string {
  if (amSchluessel.includes(b.id)) {
    return 'am Schlüssel gewählt, aber du hast keine Library mit Archivpflege — der Bereich bleibt aus'
  }
  return `Kästchen „${b.titel}“ ist an diesem Schlüssel aus (KnowledgeScout → Mein Zugang)`
}

/**
 * Bereichs-Teil der Antwort. Ohne Bereichs-Kontext (Geraet, Tests ohne
 * Route) gilt keine Auswahl: alle Werkzeuge sind registriert.
 */
export function bereicheFuerInfo() {
  const kontext = currentMcpBereiche()
  if (kontext === null) {
    return { auswahl: 'keine', hinweis: 'Ohne Schlüssel-Auswahl (Gerät): alle Werkzeuge registriert.' }
  }
  const aktiv = BEREICHE.filter((b) => kontext.aktiv.includes(b.id))
  const fehlend = BEREICHE.filter((b) => !kontext.aktiv.includes(b.id))
  return {
    aktiv: aktiv.map(kurz),
    fehlend: fehlend.map((b) => ({ ...kurz(b), grund: grund(b, kontext.amSchluessel), werkzeuge: werkzeugeImBereich(b.id) })),
    hinweis: fehlend.length === 0
      ? 'Alle Bereiche aktiv.'
      : 'Werkzeuge fehlender Bereiche sind nicht registriert. Braucht eine Aufgabe eines davon, sag der Person, '
        + 'welches Kästchen sie in KnowledgeScout unter „Mein Zugang“ an diesem Schlüssel einschalten muss.',
  }
}

/** Die Soll-Liste fuer diesen Schluessel: nur Werkzeuge aktiver Bereiche (ohne Kontext alle). */
export function sichtbareWerkzeuge(alle: readonly string[]): string[] {
  const kontext = currentMcpBereiche()
  if (kontext === null) return [...alle]
  return alle.filter((name) => {
    const eintrag = WERKZEUG_RECHTE.get(name)
    return eintrag !== undefined && kontext.aktiv.includes(eintrag.bereich)
  })
}
