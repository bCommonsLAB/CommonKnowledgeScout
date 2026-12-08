/**
 * @fileoverview Ablauf des Desktop-Starts (Welle L7, Regel 6 „Der Start der
 * Datenbank liegt nie vor dem ersten Bild")
 *
 * Reihenfolge: Erst steht das Startfenster (erstes Bild), dann laufen die
 * Schritte nacheinander — Umgebung pruefen, Datenbank vorbereiten
 * (Migrationen), Oberflaeche laden. Jeder Schritt meldet sich im Startfenster.
 * Scheitert einer, bleibt das Startfenster offen und zeigt Titel, Grund und
 * wo das Protokoll liegt; die Person beendet die App selbst. Kein leeres
 * Fenster, kein stilles Weiterlaufen mit halber Datenbank.
 *
 * Ohne Electron-Abhaengigkeit, damit der Ablauf im Unit-Test pruefbar ist
 * (`tests/unit/electron/start-ablauf.test.ts`); das Fenster selbst steht in
 * `electron/start-fenster.js`.
 *
 * @see docs/plans/geplant/offline-desktop.plan.md §6 „Leicht bleiben", L7
 */

/**
 * @typedef {Object} StartSchritt
 * @property {string} meldung Text im Startfenster, solange der Schritt laeuft
 * @property {string} fehlerTitel Ueberschrift, wenn der Schritt scheitert
 * @property {() => (void | Promise<void>)} ausfuehren
 */

/**
 * @typedef {Object} Startfenster
 * @property {Promise<void>} bereit erfuellt, sobald das Startfenster sichtbar ist
 * @property {(meldung: string) => void} schritt
 * @property {(fehler: { titel: string, grund: string, hinweis: string }) => void} fehler
 * @property {() => void} schliessen
 */

/** Grund eines Fehlers als Klartext, ohne Stapel (der steht im Protokoll). */
function grundAus(err) {
  if (err instanceof Error) {
    return err.message.trim() !== '' ? err.message : `${err.name} ohne Beschreibung (Einzelheiten im Protokoll).`;
  }
  const text = String(err);
  return text.trim() === '' ? 'Unbekannter Fehler ohne Beschreibung.' : text;
}

/**
 * Fuehrt die Schritte nach dem ersten Bild aus.
 * @param {{
 *   startfenster: Startfenster,
 *   schritte: StartSchritt[],
 *   hinweis: string,
 *   log?: (msg: string) => void,
 *   jetzt?: () => number,
 * }} opts
 * @returns {Promise<{ ok: true } | { ok: false, schritt: number, titel: string, grund: string }>}
 */
async function fuehreStartAus({ startfenster, schritte, hinweis, log = () => {}, jetzt = () => Date.now() }) {
  if (!Array.isArray(schritte) || schritte.length === 0) {
    throw new Error('Der Start braucht mindestens einen Schritt.');
  }
  await startfenster.bereit;
  const beginn = jetzt();
  log(`[Start] Startfenster sichtbar, ${schritte.length} Schritte folgen`);

  for (let i = 0; i < schritte.length; i++) {
    const { meldung, fehlerTitel, ausfuehren } = schritte[i];
    const schrittBeginn = jetzt();
    startfenster.schritt(meldung);
    try {
      await ausfuehren();
    } catch (err) {
      const grund = grundAus(err);
      log(`[Start] Schritt ${i + 1} gescheitert (${fehlerTitel}): ${err instanceof Error && err.stack ? err.stack : grund}`);
      startfenster.fehler({ titel: fehlerTitel, grund, hinweis });
      return { ok: false, schritt: i, titel: fehlerTitel, grund };
    }
    log(`[Start] Schritt ${i + 1} fertig nach ${jetzt() - schrittBeginn} ms: ${meldung}`);
  }

  log(`[Start] App bereit nach ${jetzt() - beginn} ms ab dem Startfenster`);
  startfenster.schliessen();
  return { ok: true };
}

module.exports = { fuehreStartAus, grundAus };
