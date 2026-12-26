/**
 * @fileoverview Next.js Instrumentation - External Jobs Worker Startup
 * 
 * @description
 * Next.js instrumentation hook that starts the External Jobs Worker on server startup.
 * Uses dynamic require to avoid bundling Node-only dependencies. Runs in best-effort
 * mode without propagating exceptions.
 * 
 * @module core
 * 
 * @exports
 * - register(): Starts external jobs worker on server initialization
 * 
 * @usedIn
 * - Next.js framework: Automatically called during server startup
 * 
 * @dependencies
 * - @/lib/external-jobs-worker: External jobs worker implementation
 * - @/lib/sammelmeldungen/zeitgeber: gesammelte Mails, auch nach einem Neustart
 * - @/lib/verbindung/bruecken-abholer: Abholer der Bruecke ueber das Geraet (Welle H6)
 */

export async function register(): Promise<void> {
  try {
    // Dynamischer require vermeidet bundling von Node-only Abhängigkeiten (dotenv/path)
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    const req = (0, eval)('require') as (id: string) => unknown;
    const mod = req('./lib/external-jobs-worker') as { ExternalJobsWorker?: { start: () => void } };
    mod?.ExternalJobsWorker?.start();
  } catch {
    // best-effort, keine Exceptions propagieren
  }
  // Welle H6: Abholer der Bruecke ueber das Geraet. Nur in der Node-Laufzeit;
  // ohne Geraete-Bruecke (Web-Instanz) startet er nicht und sagt das ueber `false`.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    try {
      const { starteSammelmeldungen } = await import('./lib/sammelmeldungen/zeitgeber')
      starteSammelmeldungen()
    } catch (error) {
      console.error('[sammelmeldung] Zeitgeber nicht gestartet', { fehler: error instanceof Error ? error.message : String(error) })
    }
    try {
      const { starteBrueckenAbholer } = await import('./lib/verbindung/bruecken-abholer')
      starteBrueckenAbholer()
    } catch (error) {
      console.error('[Bruecke] Abholer nicht gestartet', { fehler: error instanceof Error ? error.message : String(error) })
    }
  }
}


