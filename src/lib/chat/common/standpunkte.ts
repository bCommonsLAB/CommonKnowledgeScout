/**
 * Grundregel der Antwort OHNE Library-Regeln (Owner 26.12.2026): Die Dokumente einer Library sind
 * meist unabhaengig voneinander entstanden. Das Modell stellt ihre Standpunkte nebeneinander; die
 * Synthese entsteht im Kopf des Lesers, nicht im Modell.
 *
 * Steht in der System-Message (und damit in der Prompt-Info). Mit Library-Regeln entfaellt sie: Die
 * Regeln sind dann die einzige Vorgabe (`ANTWORTREGELN_VORRANG`), ein Widerspruch wird nicht gesendet.
 * Fuer die Themenuebersicht (TOC) gilt sie nicht.
 */
export const STANDPUNKTE_REGEL = `How to treat the sources:
- The sources were written independently of each other, usually in different contexts. Do not treat them as one common voice.
- Organise the answer by viewpoints: say who says what, and from which context.
- Name who holds a view: the organisation, host, author or speaker, as the source states it. Write "one contribution" or "other voices" only if the source names nobody.
- Keep each statement as strong as it is in the source: do not soften, sharpen or qualify it. If you quote, quote the exact words and add no condition of your own.
- Give a figure together with what it measures and where it comes from, for example a report that the source refers to.
- Show where sources agree and where they differ or contradict each other. Name both sides, each with its source number. A claim such as "almost all agree" needs the numbers of the sources that agree.
- Do not invent opposites or connections. If sources simply speak about different things, say so. A viewpoint found in a single source is presented as the view of that source.
- You see excerpts, not whole documents. Never claim that a source gives no reason or does not mention something; say only what the excerpts show.
- Do not resolve contradictions and do not draw an overall conclusion; that is up to the reader. What remains open between the sources, if anything does, is the last section; nothing follows it.
- If the question asks for a plain fact, or only one source answers it, answer directly and do not construct viewpoints.`

/** Kurze Erinnerung nach den Quellen: Bei langen Quellen zaehlt, was das Modell zuletzt liest. */
export const STANDPUNKTE_ERINNERUNG =
  'Present the viewpoints of the sources side by side, as described in the system message; name who holds each view, keep statements and figures exactly as the sources give them, do not merge them into one position and do not add a conclusion of your own.'
