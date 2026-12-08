"use client"

/**
 * Dateien, deren Freigabe lockerer ist als die Mindest-Freigabe der Library
 * (E16, Welle F1). Nur lesen: KnowledgeScout aendert keine Datei still, der
 * Owner entscheidet je Datei. Die Abfrage liest alle Twins und laeuft deshalb
 * erst auf Knopfdruck.
 */

import { useState } from 'react'
import { Button, Card, CardContent } from '@ks/ui'
import { FREIGABE_LABEL, type Freigabe } from '@/lib/freigabe/freigabe'
import type { LockerereDatei, UnlesbareFreigabe } from '@/lib/freigabe/freigabe-twin'

interface Antwort {
  lockerer: LockerereDatei[]
  unlesbar: UnlesbareFreigabe[]
}

export function LockerereDateienListe({ libraryId, mindest }: { libraryId: string; mindest: Freigabe }) {
  const [antwort, setAntwort] = useState<Antwort | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const [laedt, setLaedt] = useState(false)

  const laden = async () => {
    setLaedt(true)
    setFehler(null)
    try {
      const res = await fetch(`/api/library/${encodeURIComponent(libraryId)}/freigabe/lockerer?mindest=${mindest}`)
      const json = (await res.json()) as Antwort & { error?: string }
      if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`)
      setAntwort({ lockerer: json.lockerer, unlesbar: json.unlesbar })
    } catch (err) {
      console.error('[LockerereDateienListe] Abfrage fehlgeschlagen:', err)
      setFehler(err instanceof Error ? err.message : String(err))
    } finally {
      setLaedt(false)
    }
  }

  return (
    <Card>
      <CardContent className="space-y-3 pt-6">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            Dateien mit lockererer Freigabe als „{FREIGABE_LABEL[mindest]}“ werden nicht still geändert.
          </p>
          <Button type="button" variant="outline" onClick={laden} disabled={laedt} className="whitespace-nowrap">
            {laedt ? 'Lädt…' : 'Dateien anzeigen'}
          </Button>
        </div>
        {fehler ? <p className="text-sm text-destructive">{fehler}</p> : null}
        {antwort ? (
          <div className="space-y-2 text-sm">
            <p>{antwort.lockerer.length} Datei(en) mit lockererer Freigabe.</p>
            <ul className="max-h-64 list-disc space-y-0.5 overflow-auto pl-5">
              {antwort.lockerer.map((d) => (
                <li key={d.sourceId}>
                  {d.sourceName} — {FREIGABE_LABEL[d.freigabe]}
                  {d.ausBestandsregel ? ' (nicht gesetzt, gilt als öffentlich)' : ''}
                </li>
              ))}
            </ul>
            {antwort.unlesbar.length > 0 ? (
              <ul className="list-disc space-y-0.5 pl-5 text-destructive">
                {antwort.unlesbar.map((u) => (
                  <li key={u.sourceId}>{u.sourceName}: {u.fehler}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
