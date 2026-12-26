/**
 * @fileoverview Meldet Hochladen und Loeschen an den Server, wenn der Browser
 * direkt mit dem Speicher spricht (OneDrive) und keine unserer Routen es sieht.
 *
 * Laeuft nebenher: Die Datei ist schon geschrieben oder geloescht, ein
 * Fehlschlag wird im Browser-Log gemeldet und haelt nichts auf. Auf dem Server
 * tut die Funktion nichts; dort kennt der Aufrufer die Person selbst.
 *
 * @module urheberschaft
 */

import type { StueckEreignis } from './ereignis'

export type BrowserMeldung = Pick<StueckEreignis, 'sourceId' | 'name' | 'ordnerId'> & { aktion: 'hochgeladen' | 'ersetzt' | 'geloescht' }

export function meldeImBrowser(libraryId: string, meldung: BrowserMeldung, ordnerName: () => Promise<string>): void {
  if (typeof window === 'undefined') return
  void (async () => {
    const ordner = meldung.ordnerId && meldung.ordnerId !== 'root' ? await ordnerName() : ''
    if (ordner.startsWith('_') || ordner.startsWith('.')) return // Twin-Ordner und interne Ablage
    const antwort = await fetch(`/api/library/${encodeURIComponent(libraryId)}/stueck-ereignisse`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(meldung), keepalive: true,
    })
    if (!antwort.ok) throw new Error(`HTTP ${antwort.status}`)
  })().catch((error) => console.warn('[urheberschaft] Handlung nicht festgehalten:', meldung.aktion, error))
}
