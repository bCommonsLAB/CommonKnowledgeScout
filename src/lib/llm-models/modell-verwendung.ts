/**
 * @fileoverview Welche Libraries haben welches Modell eingestellt? (02.12.2026)
 *
 * @description
 * Reine Pruefung ohne Datenbank: Sie liest die Modell-Felder der
 * Library-Konfiguration und ordnet jeden gespeicherten Wert der globalen Liste
 * (`llm_models`) zu. Grundlage fuer die Admin-Ansicht „Libraries mit
 * unbekannten Modellen" und fuer die Warnung beim Abschalten/Loeschen.
 *
 * Gepruefte Felder (alle Stellen, an denen eine Modell-ID aus der Liste steht):
 *  - `secretaryService.llmModel` — Transformation (Template-Transformation)
 *  - `chat.models.chat`          — Chat-Antworten
 * Nicht geprueft: `chat.models.embeddings` und `chat.embeddings.embeddingModel`
 * — Embedding-Modelle stehen nicht in der Sprachmodell-Liste.
 *
 * Ein unbekannter Wert wird nur gemeldet, nie ersetzt.
 *
 * @module llm-models
 */

import type { ModellFeld, ModellVerwendung, ModellVerwendungStatus } from '@/types/sprachmodell'

interface FeldBeschreibung {
  feld: ModellFeld
  feldName: string
  einstellung: string
}

/** Reihenfolge = Reihenfolge der Ausgabe je Library. */
export const MODELL_FELDER: readonly FeldBeschreibung[] = [
  { feld: 'transformation', feldName: 'Transformation', einstellung: 'Einstellungen → Erweitert → Verarbeitung' },
  { feld: 'chat', feldName: 'Chat', einstellung: 'Einstellungen → Erweitert → Suche & KI' },
]

/** Eine Library-Kopie mit den rohen Werten ihrer Modell-Felder (undefined/null/'' = nicht gesetzt). */
export interface LibraryModellWerte {
  libraryId: string
  label: string | null
  ownerEmail: string | null
  werte: Record<ModellFeld, unknown>
}

export interface ListenModell {
  modelId: string
  isActive: boolean
}

function nichtGesetzt(wert: unknown): boolean {
  return wert === undefined || wert === null || (typeof wert === 'string' && wert.trim() === '')
}

function statusVon(wert: unknown, liste: Map<string, boolean>): ModellVerwendungStatus {
  if (typeof wert !== 'string') return 'ungueltig'
  const aktiv = liste.get(wert.trim())
  if (aktiv === undefined) return 'fehlt'
  return aktiv ? 'aktiv' : 'abgeschaltet'
}

function alsText(wert: unknown): string {
  return typeof wert === 'string' ? wert.trim() : JSON.stringify(wert)
}

/** Jede gesetzte Modell-Einstellung jeder Library mit ihrem Stand zur Liste. */
export function ermittleModellVerwendung(
  libraries: readonly LibraryModellWerte[],
  modelle: readonly ListenModell[],
): ModellVerwendung[] {
  const liste = new Map(modelle.map((m) => [m.modelId, m.isActive]))
  const ergebnis: ModellVerwendung[] = []
  for (const lib of libraries) {
    for (const { feld, feldName, einstellung } of MODELL_FELDER) {
      const wert = lib.werte[feld]
      if (nichtGesetzt(wert)) continue
      ergebnis.push({
        libraryId: lib.libraryId, label: lib.label, ownerEmail: lib.ownerEmail,
        feld, feldName, einstellung, wert: alsText(wert), status: statusVon(wert, liste),
      })
    }
  }
  return ergebnis
}

/** Nur die Einstellungen, die in der Auswahl nicht mehr waehlbar sind. */
export function unbekannteModelle(verwendungen: readonly ModellVerwendung[]): ModellVerwendung[] {
  return verwendungen.filter((v) => v.status !== 'aktiv')
}

/** Wer hat dieses Modell eingestellt? Fuer die Warnung vor Abschalten/Loeschen. */
export function verwendungVon(verwendungen: readonly ModellVerwendung[], modelId: string): ModellVerwendung[] {
  return verwendungen.filter((v) => v.wert === modelId)
}
