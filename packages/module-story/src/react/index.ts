/**
 * `@ks/module-story/react` — die montierbaren Bausteine des Story-Modus.
 *
 * BEWUSST ein eigener Einstiegspunkt neben dem React-freien Wurzel-Barrel
 * (wie `@ks/module-explorer/react`).
 *
 * Regeln (Plan `story-dreiteilung-fragenchronik`, Abschnitt Paketierung):
 * - jeder Request geht ueber die Instanz (`InstanceApi` aus `@ks/api-client`),
 *   kein nacktes `fetch` — Test `tests/unit/packages/module-story/instanz-fetch.test.ts`
 * - kein `next/*`, kein Clerk, kein `@/` — Test `paket-schnitt.test.ts`
 * - Chat-Vokabular nur ueber `@ks/contracts`; `src/lib/chat` bleibt Server-Stack
 * - was das Paket nicht kennen darf (Anmeldung, Detailansicht, wo die
 *   Perspektive gespeichert wird), kommt als Slot oder Prop
 */

export type { StoryAuswahl, ChronikFrage, ChronikSitzung, AktiveSitzung, StoryKopf } from './types'
export { STORY_UEBERSICHT } from './types'
export { storyAuswahlAtom, storyGliederungAtom, storyAktiveSitzungAtom, storyUebersichtAktionAtom, storySitzungenStandAtom, storyPerspektiveGespeichertAtom, type UebersichtAktion } from './atoms'
export { kurztitel, kurztitelFuer } from './kurztitel'
export { themaZuFrage } from './thema-zu-frage'
export { useStorySitzungen, type UseStorySitzungenParams, type UseStorySitzungenResult } from './use-story-sitzungen'
export { StoryChronik, type StoryChronikProps } from './story-chronik'
export { Gliederung, aktivesThema, type GliederungProps } from './gliederung'
export { StoryUebersicht, type StoryUebersichtProps } from './story-uebersicht'
export { StoryThema, type StoryThemaProps } from './story-thema'
export { Kennzahlen, zaehlerText, type Kennzahl, type KennzahlArt } from './kennzahlen'
export { VerarbeitungEinfach, verarbeitungInWorten, type VerarbeitungEinfachProps, type VerarbeitungZeile } from './verarbeitung-einfach'
export { auswahlZuKennung, auswahlAusKennung, istNachtrag } from './auswahl-kennung'

// D6b: die Konversation im Paket — Verlauf, Stream und reine Helfer.
export type { AntwortLaenge, Perspektive, Nachricht, FrageAntwort, AnfrageRahmen } from './konversation/types'
export { ANTWORT_LAENGEN, ANTWORT_LAENGE_STANDARD } from './konversation/types'
export { verlaufZuNachrichten, paare, fragenAusVerlauf, frageZurAuswahl, konversationAuswaehlen, auswahlRueckfall, VERLAUF_LIMIT, type VerlaufEintrag } from './konversation/verlauf'
export { useStoryVerlauf, verlaufMischen, type UseStoryVerlaufParams, type UseStoryVerlaufResult } from './konversation/use-story-verlauf'
export { useStoryStream, type UseStoryStreamParams, type UseStoryStreamResult } from './konversation/use-story-stream'
export { streamAdresse, promptVorschauAdresse, streamKoerper, gespraechsverlauf, fehlerText } from './konversation/anfrage'
export { sseSchritte } from './konversation/sse'
export { AntwortText, type AntwortTextProps } from './konversation/antwort-text'
export { mitMarkenTiteln, belegeNachDokument, belegTitel } from './konversation/zitat-titel'
export { StoryKonversation, type StoryKonversationProps, type AntwortKopfApi } from './konversation/story-konversation'
export { StoryEingabe, type StoryEingabeProps } from './konversation/story-eingabe'
// Welle N1: die Eingabe als sichtbares Feld (Startseite einer Library).
export { StoryEingabeInline, type StoryEingabeInlineProps } from './konversation/story-eingabe-inline'
// 22.12.2026: Frage an ein einzelnes Dokument (Detailansicht).
export { DokumentFrage, type DokumentFrageProps } from './konversation/dokument-frage'
export { useStorySitzungId, type UseStorySitzungIdResult } from './story-root/use-story-sitzung-id'
export { useStoryKonversation, type UseStoryKonversationParams } from './story-root/use-story-konversation'
// 10.11.2026: nach „Mit dieser Perspektive starten" die letzte Frage neu stellen.
export { useNeuStellen, neuStellenEntscheiden, type UseNeuStellenParams } from './story-root/use-neu-stellen'
export { StoryRoot, type StoryRootProps } from './story-root'
export { StoryKopfzeile, type StoryKopfzeileProps } from './story-kopfzeile'

// 09.10.2026: die Perspektiv-Wahl als Dialog — ersetzt die Perspektiv-Seite der App.
export { PerspektiveDialog, type PerspektiveDialogProps } from './perspektive/perspektive-dialog'
export type { AntwortLaengeWahl } from './perspektive/antwort-laenge-abschnitt'
export type { AntwortArtWahl } from './perspektive/antwort-art-abschnitt'
export { PerspektivePlaketten } from './perspektive/perspektive-plaketten'
export { PerspektiveLabels, perspektiveLabels, ersterMitRest, type PerspektiveLabelsProps, type PerspektiveLabel } from './perspektive/perspektive-labels'
export {
  umschalten,
  gesperrt,
  gewaehlt,
  modelleFuerSprache,
  modellNachSprachwechsel,
  sprachenSortiert,
  zumSpeichern,
  kannSpeichern,
  MAX_AUSWAHL,
  type PerspektivWahl,
} from './perspektive/regeln'
