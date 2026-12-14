"use client"

/**
 * Knopf „Verbindung testen" unter den Secretary-Einstellungen (Befund D3b).
 * Geprüft wird die GESPEICHERTE Verbindung — so, wie ein Auftrag sie nutzt.
 * Bei ungespeicherten Änderungen ist der Knopf gesperrt und sagt warum.
 */

import { useState } from 'react'
import { Button } from '@ks/ui'
import type { SecretaryVerbindungsBericht } from '@/lib/secretary/verbindung-pruefen'

interface SecretaryVerbindungTestProps {
  libraryId: string
  ungespeichert: boolean
}

const SCHLUESSEL_TEXT: Record<SecretaryVerbindungsBericht['schluessel'], string> = {
  gueltig: 'gültig',
  ungueltig: 'abgelehnt',
  fehlt: 'keiner gespeichert',
  'nicht-pruefbar': 'nicht vorab prüfbar',
  fehler: 'Prüfung gescheitert',
}

export function SecretaryVerbindungTest({ libraryId, ungespeichert }: SecretaryVerbindungTestProps) {
  const [laeuft, setLaeuft] = useState(false)
  const [bericht, setBericht] = useState<SecretaryVerbindungsBericht | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)

  async function testen() {
    setLaeuft(true)
    setFehler(null)
    setBericht(null)
    try {
      const res = await fetch(`/api/libraries/${encodeURIComponent(libraryId)}/secretary-verbindung`, { method: 'POST' })
      const json: unknown = await res.json().catch(() => null)
      if (!res.ok) {
        const text = json && typeof json === 'object' ? (json as { error?: unknown }).error : undefined
        setFehler(typeof text === 'string' ? text : `Prüfung gescheitert (${res.status})`)
        return
      }
      setBericht(json as SecretaryVerbindungsBericht)
    } catch (e) {
      setFehler(e instanceof Error ? e.message : String(e))
    } finally {
      setLaeuft(false)
    }
  }

  return (
    <div className="space-y-3 rounded-lg border p-4">
      <div className="flex items-center justify-between gap-4">
        <div className="text-sm text-muted-foreground">
          {ungespeichert
            ? 'Erst speichern: Geprüft wird die gespeicherte Verbindung.'
            : 'Prüft Adresse, Schlüssel und Dienste des Secretary, so wie ein Auftrag sie nutzt.'}
        </div>
        <Button type="button" variant="outline" onClick={testen} disabled={laeuft || ungespeichert}>
          {laeuft ? 'Wird geprüft …' : 'Verbindung testen'}
        </Button>
      </div>
      {fehler && <p className="text-sm text-destructive">{fehler}</p>}
      {bericht && (
        <div className={`space-y-1 text-sm ${bericht.ok ? 'text-green-700 dark:text-green-400' : 'text-destructive'}`}>
          <p className="font-medium">{bericht.ok ? 'Verbindung in Ordnung' : 'Verbindung nicht bereit'}</p>
          <ul className="list-disc pl-5 text-foreground">
            <li>Quelle: {bericht.quelle === 'library-custom' ? 'eigene Einstellung der Library' : 'Umgebung der Anwendung'}</li>
            <li>Gespeicherte Adresse: {bericht.adresse ?? 'keine'}</li>
            <li>Erreichbar: {bericht.erreichbar === null ? 'nicht geprüft' : bericht.erreichbar ? 'ja' : 'nein'}</li>
            <li>Schlüssel: {SCHLUESSEL_TEXT[bericht.schluessel]}</li>
            {bericht.dienste && <li>Dienste: {bericht.dienste}</li>}
          </ul>
          {bericht.meldungen.map((m) => <p key={m}>{m}</p>)}
        </div>
      )}
    </div>
  )
}
