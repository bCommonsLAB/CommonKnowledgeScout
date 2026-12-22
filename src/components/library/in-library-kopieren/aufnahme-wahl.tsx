'use client'

/**
 * Welle BR7, P3 (Owner-Entscheid 22.12.2026): Haekchen „gleich in Galerie und
 * Suche aufnehmen“ im Dialog „Kopieren nach …“, nach dem Plan. Die Sprache der
 * Transformation kommt aus dem Plan; bei mehreren waehlt die Person, es wird
 * keine still angenommen. Ohne Transformation ist nichts aufzunehmen.
 */

import * as React from 'react'
import { Checkbox, Label } from '@ks/ui'
import type { Aufnahme } from '@/lib/uebergabe/kopie-aufnehmen'

export function AufnahmeWahl(props: {
  sprachen: string[]
  aufnehmen: boolean
  sprache: string
  onAufnehmen: (wert: boolean) => void
  onSprache: (wert: string) => void
}) {
  const { sprachen, aufnehmen, sprache, onAufnehmen, onSprache } = props
  if (sprachen.length === 0) {
    return <p className="text-xs text-muted-foreground">Keine Transformation vorhanden — in Galerie und Suche lässt sich die Kopie erst nach dem Transformieren aufnehmen.</p>
  }
  return (
    <div className="space-y-2 rounded border p-2">
      <div className="flex items-center gap-2">
        <Checkbox id="kopie-aufnehmen" checked={aufnehmen} onCheckedChange={(w) => onAufnehmen(w === true)} />
        <Label htmlFor="kopie-aufnehmen" className="text-sm">gleich in Galerie und Suche aufnehmen</Label>
      </div>
      {aufnehmen && sprachen.length > 1 ? (
        <select aria-label="Sprache der Transformation" className="h-8 w-full rounded-md border bg-background px-2 text-xs" value={sprache}
          onChange={(e) => onSprache(e.target.value)}>
          <option value="" disabled>Sprache der Transformation wählen …</option>
          {sprachen.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      ) : null}
      <p className="text-xs text-muted-foreground">Nur diese Kopie; den ganzen Suchindex baut weiter die Prozessbegleitung oder der Owner neu.</p>
    </div>
  )
}

/** Ergebnis der Aufnahme in einem Satz. */
export function AufnahmeErgebnis({ aufnahme }: { aufnahme: Aufnahme }) {
  switch (aufnahme.status) {
    case 'gestartet':
      return <p className="text-green-700">Aufnahme in Galerie und Suche läuft (Vorlage {aufnahme.vorlage}, Sprache {aufnahme.sprache}).</p>
    case 'uebersprungen':
      return <p className="text-amber-700">Nicht in Galerie und Suche aufgenommen: {aufnahme.grund}</p>
    case 'fehler':
      return <p className="text-destructive">Aufnahme gescheitert: {aufnahme.grund}</p>
    default: {
      const unbekannt: never = aufnahme
      throw new Error(`Unbekannter Aufnahme-Status: ${JSON.stringify(unbekannt)}`)
    }
  }
}
