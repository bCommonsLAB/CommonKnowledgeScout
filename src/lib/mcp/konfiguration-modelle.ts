/**
 * @fileoverview Bereich `modelle` von `konfiguration_lesen`/`konfiguration_setzen` (Owner 03.12.2026): reine Funktionen.
 *
 * @description
 * Zwei Library-Einstellungen nennen ein Sprachmodell der KS-Liste (`llm_models`):
 *  - `secretaryService.llmModel` — Transformation
 *  - `chat.models.chat`          — Chat
 * Stehen dort veraltete Modelle, scheitern Transformationen beim Anbieter. Der
 * Owner setzt beide Felder ausdruecklich ueber die Bruecke. Das ist die
 * Einstellung der Library, kein Modell je Aufruf (Owner-Entscheid 28.08.2026
 * bleibt). Gesetzt wird nur die ID eines AKTIVEN Modells der Liste — kein
 * Raten, kein Ersatz; `""` entfernt das Feld, dann greift die Vorgabe.
 * Der Stand zur Liste kommt aus `modell-verwendung.ts`.
 *
 * Embeddings und Temperatur (`chat.models.embeddings`, `.temperature`) und
 * alle uebrigen Felder von `secretaryService` (auch `apiKey`) bleiben
 * unangetastet und erscheinen nie in einer Antwort.
 *
 * @module mcp
 */

import { ermittleModellVerwendung, type ListenModell } from '@/lib/llm-models/modell-verwendung'
import type { ModellFeld, ModellVerwendungStatus } from '@/types/sprachmodell'

/** `leer` = Feld nicht gesetzt, die Vorgabe greift. */
export type ModellFeldStatus = ModellVerwendungStatus | 'leer'

export interface ModelleEingabe {
  transformation?: string
  chat?: string
}

/** Der Teil der Library-Konfiguration, den dieser Bereich liest und schreibt. */
export interface ModellKonfiguration {
  secretaryService?: unknown
  chat?: unknown
}

export const TRANSFORMATION_VORGABE =
  'Vorgabe des Secretary (Dashboard, Use-Case chat_completion) — von hier nicht einsehbar'

const FELDER: readonly ModellFeld[] = ['transformation', 'chat']

function alsObjekt(wert: unknown): Record<string, unknown> {
  return wert !== null && typeof wert === 'object' && !Array.isArray(wert) ? (wert as Record<string, unknown>) : {}
}

function rohwerte(config: ModellKonfiguration | undefined): Record<ModellFeld, unknown> {
  return {
    transformation: alsObjekt(config?.secretaryService).llmModel,
    chat: alsObjekt(alsObjekt(config?.chat).models).chat,
  }
}

/** Gespeicherter Wert und Stand zur Liste je Feld (Status aus `modell-verwendung.ts`). */
function feldStaende(
  config: ModellKonfiguration | undefined,
  liste: readonly ListenModell[],
): Record<ModellFeld, { gespeichert: string | null; status: ModellFeldStatus }> {
  const verwendungen = ermittleModellVerwendung([{ libraryId: '', label: null, ownerEmail: null, werte: rohwerte(config) }], liste)
  const stand = (feld: ModellFeld) => {
    const v = verwendungen.find((x) => x.feld === feld)
    return v ? { gespeichert: v.wert, status: v.status as ModellFeldStatus } : { gespeichert: null, status: 'leer' as const }
  }
  return { transformation: stand('transformation'), chat: stand('chat') }
}

function waehlbar(liste: readonly ListenModell[]): string[] {
  return liste.filter((m) => m.isActive).map((m) => m.modelId)
}

/** Lesesicht des Bereichs `modelle`. */
export function modelleSicht(config: ModellKonfiguration | undefined, liste: readonly ListenModell[]) {
  const aktive = waehlbar(liste)
  return {
    ...feldStaende(config, liste),
    vorgaben: { transformation: TRANSFORMATION_VORGABE, chat: aktive[0] ?? null },
    waehlbar: aktive,
  }
}

/** Wirft, wenn `wert` keine ID eines aktiven Modells der Liste ist — nennt die waehlbaren IDs. */
function pruefeModell(feld: ModellFeld, wert: string, liste: readonly ListenModell[]): void {
  const eintrag = liste.find((m) => m.modelId === wert)
  if (eintrag?.isActive) return
  const grund = eintrag ? 'ist in der KS-Liste abgeschaltet' : 'steht nicht in der KS-Liste'
  const aktive = waehlbar(liste)
  throw new Error(
    `modelle.${feld}: "${wert}" ${grund} — waehlbar: ${aktive.length > 0 ? aktive.join(', ') : '(keine aktiven Modelle)'}; "" entfernt das Feld`,
  )
}

export interface ModelleErgebnis {
  secretaryService: Record<string, unknown> | undefined
  chat: Record<string, unknown> | undefined
  geaendert: string[]
  felder: Partial<Record<ModellFeld, { vorher: string | null; nachher: string | null }>>
}

/**
 * Neuer Zustand von `secretaryService` und `chat` nach der Eingabe. Nur genannte
 * Felder aendern sich; `""` loescht. Wirft bei unbekanntem oder abgeschaltetem Modell.
 */
export function wendeModelleAn(
  config: ModellKonfiguration | undefined,
  eingabe: ModelleEingabe,
  liste: readonly ListenModell[],
): ModelleErgebnis {
  const altSecretary = config?.secretaryService === undefined ? undefined : alsObjekt(config.secretaryService)
  const altChat = config?.chat === undefined ? undefined : alsObjekt(config.chat)
  const vorher = feldStaende(config, liste)
  let secretaryService = altSecretary
  let chat = altChat
  const geaendert: string[] = []
  const felder: ModelleErgebnis['felder'] = {}

  for (const feld of FELDER) {
    const roh = eingabe[feld]
    if (roh === undefined) continue
    const wert = roh.trim()
    if (wert !== '') pruefeModell(feld, wert, liste)
    const nachher = wert === '' ? null : wert
    felder[feld] = { vorher: vorher[feld].gespeichert, nachher }
    if (vorher[feld].gespeichert === nachher && vorher[feld].status !== 'ungueltig') continue
    geaendert.push(`modelle.${feld}`)
    if (feld === 'transformation') {
      const neu = { ...(altSecretary ?? {}) }
      if (nachher === null) delete neu.llmModel
      else neu.llmModel = nachher
      secretaryService = neu
    } else {
      const models = { ...alsObjekt(altChat?.models) }
      if (nachher === null) delete models.chat
      else models.chat = nachher
      const neu: Record<string, unknown> = { ...(altChat ?? {}), models }
      if (Object.keys(models).length === 0) delete neu.models
      chat = neu
    }
  }
  return { secretaryService, chat, geaendert, felder }
}
