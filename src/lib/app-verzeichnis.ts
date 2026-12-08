/**
 * Ordner, in dem die Anwendung liegt (mit `public/`, `node_modules/`).
 *
 * Server (Next.js, Docker): der Prozess laeuft im Projekt- bzw. Image-Ordner,
 * also `process.cwd()`.
 *
 * Desktop-App (paketiert): Next.js laeuft im Electron-Hauptprozess, dessen
 * Arbeitsordner der Installationsordner ist, NICHT der App-Ordner
 * (`resources/app.asar`). Electron setzt dafuer `KS_APP_DIR` auf
 * `app.getAppPath()` (electron/main.js). Befund 07.12.2026: ohne das lieferte
 * `/docs` in der Desktop-App „Documentation not found“.
 *
 * Kein stilles Ausweichen: Ist `KS_APP_DIR` gesetzt, aber leer, ist das ein
 * Fehler. Nicht gesetzt heisst ausdruecklich „Server-Betrieb“.
 */
export function appVerzeichnis(env: Readonly<Record<string, string | undefined>> = process.env): string {
  const wert = env.KS_APP_DIR
  if (wert === undefined) return process.cwd()
  if (wert.trim() === '') {
    throw new Error('KS_APP_DIR ist gesetzt, aber leer — die Desktop-App muss den App-Ordner nennen.')
  }
  return wert
}
