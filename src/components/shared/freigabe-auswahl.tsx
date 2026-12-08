"use client"

/**
 * Auswahl der Freigabe (E16, Welle F1): „Öffentlich" oder „Intern", gut
 * sichtbar mit je einem Satz, was der Wert bedeutet. Gesperrte Werte bleiben
 * sichtbar und nennen den Grund (Mindest-Freigabe der Library; „intern" ist
 * seit F3 waehlbar). Welche Werte waehlbar sind, entscheidet `waehlbareFreigaben`.
 * Genutzt im Dialog „Aufbereiten & Publizieren" und in den Einstellungen.
 */

import { Label, RadioGroup, RadioGroupItem } from '@ks/ui'
import { FREIGABE_LABEL, istFreigabe, type Freigabe, type FreigabeWahl } from '@/lib/freigabe/freigabe'

/** Was ein Wert fuer die Datei bedeutet (einfache Sprache). */
export const FREIGABE_BEDEUTUNG: Readonly<Record<Freigabe, string>> = {
  oeffentlich:
    'Bilder gehen schon beim Transkribieren in die Medienablage (öffentliche Adressen), damit du danach ein Titelbild wählen kannst. Beim Publizieren auch das Original.',
  intern:
    'Datei und Bilder bleiben im Kreis der Library: kein Original, kein Titelbild, keine Anhänge in der Medienablage. Nur Text, Metadaten und Suchdaten gehen in die Datenbank; Besucher der öffentlichen Galerie sehen die Datei nicht. Einzelne Bilder kannst du später freigeben.',
}

interface FreigabeAuswahlProps {
  /** Eindeutiger Praefix fuer die Ids der Knoepfe. */
  idPrefix: string
  wert: Freigabe
  wahl: readonly FreigabeWahl[]
  onChange: (freigabe: Freigabe) => void
  disabled?: boolean
}

export function FreigabeAuswahl({ idPrefix, wert, wahl, onChange, disabled }: FreigabeAuswahlProps) {
  return (
    <RadioGroup
      value={wert}
      onValueChange={(v) => {
        if (!istFreigabe(v)) {
          console.error(`[FreigabeAuswahl] Unerwarteter Wert: "${v}"`)
          return
        }
        onChange(v)
      }}
      disabled={disabled}
      className="gap-3"
      aria-label="Freigabe der Datei"
    >
      {wahl.map(({ freigabe, waehlbar, grund }) => {
        const id = `${idPrefix}-${freigabe}`
        return (
          <div key={freigabe} className="flex items-start gap-2">
            <RadioGroupItem id={id} value={freigabe} disabled={disabled || !waehlbar} className="mt-0.5" />
            <div className="space-y-0.5">
              <Label htmlFor={id} className={waehlbar ? 'font-medium' : 'font-medium text-muted-foreground'}>
                {FREIGABE_LABEL[freigabe]}
              </Label>
              <p className="text-xs text-muted-foreground">{FREIGABE_BEDEUTUNG[freigabe]}</p>
              {!waehlbar && grund ? <p className="text-xs text-amber-700 dark:text-amber-400">{grund}</p> : null}
            </div>
          </div>
        )
      })}
    </RadioGroup>
  )
}
