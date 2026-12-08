"use client"

/**
 * Abschnitt „Freigabe der Datei" im Dialog „Aufbereiten & Publizieren"
 * (E16, Welle F1). Gut sichtbar oben im Dialog:
 * - Datei ohne Twin: Auswahl „Öffentlich" / „Intern"; gespeichert wird sie mit
 *   dem ersten Twin.
 * - Datei mit Twin: Wert anzeigen (fehlt das Feld, steht dort die
 *   Bestandsregel) und seit Welle F4 ein Knopf zum Wechsel mit Rueckfrage
 *   (`freigabe-wechsel-knopf.tsx`).
 */

import { ShieldCheck } from 'lucide-react'
import { FREIGABE_LABEL, type Freigabe } from '@/lib/freigabe/freigabe'
import { FREIGABE_BEDEUTUNG, FreigabeAuswahl } from '@/components/shared/freigabe-auswahl'
import type { FreigabeStand } from './use-freigabe-der-datei'
import { FreigabeWechselKnopf } from './freigabe-wechsel-knopf'

interface FreigabeAbschnittProps {
  stand: FreigabeStand
  gewaehlt: Freigabe
  onChange: (freigabe: Freigabe) => void
  disabled?: boolean
  libraryId: string
  sourceId: string
  /** Nach einem Wechsel den Stand neu laden (Welle F4). */
  onGewechselt: () => void
}

export function FreigabeAbschnitt({ stand, gewaehlt, onChange, disabled, libraryId, sourceId, onGewechselt }: FreigabeAbschnittProps) {
  return (
    <section className="mb-4 rounded-lg border border-primary/40 bg-primary/5 p-4" aria-labelledby="freigabe-titel">
      <div className="mb-2 flex items-center gap-2">
        <ShieldCheck className="size-5 text-primary" />
        <h3 id="freigabe-titel" className="text-sm font-semibold">Freigabe der Datei</h3>
      </div>
      {stand.art === 'laedt' ? <p className="text-xs text-muted-foreground">Lädt…</p> : null}
      {stand.art === 'fehler' ? (
        <p className="text-xs text-destructive">
          Freigabe nicht lesbar: {stand.fehler}. Beim Start entscheidet der Server nach der Regel der Library.
        </p>
      ) : null}
      {stand.art === 'neu' ? (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            Darf diese Datei den Kreis der Library verlassen? Der Wert wird mit dem ersten Twin gespeichert.
          </p>
          <FreigabeAuswahl idPrefix="pipeline-freigabe" wert={gewaehlt} wahl={stand.wahl} onChange={onChange} disabled={disabled} />
        </div>
      ) : null}
      {stand.art === 'bestehend' ? (
        <div className="space-y-1 text-xs">
          <p>
            <span className="font-medium">{FREIGABE_LABEL[stand.bestehend.freigabe]}</span>
            {stand.bestehend.ausBestandsregel ? ' — nicht gesetzt, gilt als öffentlich (Datei aus der Zeit vor der Freigabe).' : null}
          </p>
          <p className="text-muted-foreground">{FREIGABE_BEDEUTUNG[stand.bestehend.freigabe]}</p>
          <p className="text-muted-foreground">
            Die Freigabe wurde mit dem ersten Twin gespeichert und gilt für alle Schritte. Ein neuer Auftrag ändert sie
            nicht; wechseln geht nur hier.
          </p>
          <FreigabeWechselKnopf
            libraryId={libraryId}
            sourceId={sourceId}
            aktuell={stand.bestehend.freigabe}
            mindest={stand.mindest}
            onGewechselt={onGewechselt}
            disabled={disabled}
          />
        </div>
      ) : null}
    </section>
  )
}
