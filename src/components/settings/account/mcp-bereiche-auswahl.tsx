"use client"

/**
 * @fileoverview Auswahl der Aufgabenbereiche eines MCP-Schluessels (Vorhaben 5, BR3).
 *
 * @description
 * Je Bereich ein Kaestchen mit „darf …“ und „schlimmstenfalls …“, aufklappbar
 * die Werkzeuge im Klartext (Titel). Darueber die Zuschnitte als Vorauswahl.
 * Texte und Werkzeuge kommen aus dem Katalog des Servers — derselben Quelle
 * wie Bruecke und `bruecke_info`. Die Anwenderin waehlt Bereiche, nie
 * Werkzeugnamen. „Nachschlagen“ ist Pflicht; „Entfernen“ zeigt einen
 * Warnsatz, sobald es an ist.
 */

import { Button, Checkbox } from '@ks/ui'
import { PFLICHT_BEREICH, normalisiereBereiche, zuschnittFuer, type BereichId } from "@/lib/mcp/werkzeug-bereiche"
import type { BereichsKatalog } from "./mcp-key-types"

interface McpBereicheAuswahlProps {
  katalog: BereichsKatalog
  value: BereichId[]
  onChange: (bereiche: BereichId[]) => void
  disabled: boolean
}

const WARNSATZ_ENTFERNEN =
  "Achtung: Mit „Entfernen“ darf der Agent löschen, Quellen verwerfen und depublizieren. Das lässt sich nicht oder nur schwer rückgängig machen."

export function McpBereicheAuswahl({ katalog, value, onChange, disabled }: McpBereicheAuswahlProps) {
  const aktuell = zuschnittFuer(value)

  const umschalten = (id: BereichId, an: boolean) => {
    const neu = an ? [...value, id] : value.filter((b) => b !== id)
    onChange(normalisiereBereiche(neu))
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">Zuschnitt:</span>
        {katalog.zuschnitte.map((z) => (
          <Button
            key={z.id}
            type="button"
            size="sm"
            variant={aktuell === z.id ? "default" : "outline"}
            aria-pressed={aktuell === z.id}
            onClick={() => onChange([...z.bereiche])}
            disabled={disabled}
            title={z.fuer}
          >
            {z.titel}
          </Button>
        ))}
        {aktuell === null && <span className="text-xs text-muted-foreground">eigene Auswahl</span>}
      </div>

      <ul className="space-y-2">
        {katalog.bereiche.map((b) => {
          const an = value.includes(b.id)
          const pflicht = b.id === PFLICHT_BEREICH
          const feld = `bereich-${b.id}`
          return (
            <li key={b.id} className="rounded-md border p-3">
              <div className="flex items-start gap-3">
                <Checkbox
                  id={feld}
                  checked={an}
                  disabled={disabled || pflicht}
                  onCheckedChange={(checked) => umschalten(b.id, checked === true)}
                  className="mt-0.5"
                />
                <div className="min-w-0 space-y-1 text-sm">
                  <label htmlFor={feld} className="font-medium">{b.titel}</label>
                  <p>darf {b.darf}</p>
                  <p className="text-muted-foreground">schlimmstenfalls: {b.schlimmstenfalls}</p>
                  {b.id === "entfernen" && an && <p className="text-destructive">{WARNSATZ_ENTFERNEN}</p>}
                  {b.hinweis && !(b.id === "entfernen" && an) && (
                    <p className="text-xs text-muted-foreground">{b.hinweis}</p>
                  )}
                  <details className="text-xs text-muted-foreground">
                    <summary className="cursor-pointer">Werkzeuge in diesem Bereich ({b.werkzeuge.length})</summary>
                    <ul className="mt-1 list-disc pl-5">
                      {b.werkzeuge.map((w) => (
                        <li key={w.name}>{w.titel}</li>
                      ))}
                    </ul>
                  </details>
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
