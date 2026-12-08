"use client"

/**
 * Erweitert · Extraktion — Mindest-Freigabe der Dateien (E16, Welle F1).
 * Ein Config-Schluessel (`mindestFreigabe`), ein Speichern-Knopf.
 *
 * Je Datei geht es nur strenger als hier eingestellt. Wird der Wert erhoeht,
 * aendert KnowledgeScout keine Datei still: Darunter steht die Liste der
 * Dateien mit lockererer Freigabe, der Owner entscheidet je Datei.
 * Der Server prueft den Wert beim Speichern noch einmal.
 */

import { useEffect, useState, type FormEvent } from 'react'
import { Card, CardContent } from '@ks/ui'
import {
  FREIGABE_LABEL,
  FREIGABE_VORGABE,
  mindestFreigabeDerLibrary,
  waehlbareFreigaben,
  type Freigabe,
} from '@/lib/freigabe/freigabe'
import { FreigabeAuswahl } from '@/components/shared/freigabe-auswahl'
import { useLibraryConfigPatch } from './use-library-config-patch'
import { NoLibrarySelected, SaveRow } from './advanced-form-shell'
import { LockerereDateienListe } from './lockerere-dateien-liste'

/** Gespeicherter Wert oder der Grund, warum er unlesbar ist (kein stiller Ersatz). */
function gespeicherterWert(config: { mindestFreigabe?: unknown } | undefined): { wert: Freigabe } | { fehler: string } {
  try {
    return { wert: mindestFreigabeDerLibrary(config) }
  } catch (err) {
    console.error('[FreigabeForm] Gespeicherte Mindest-Freigabe unlesbar:', err)
    return { fehler: err instanceof Error ? err.message : String(err) }
  }
}

export function FreigabeForm() {
  const { activeLibrary, isLoading, patchConfig } = useLibraryConfigPatch()
  const gespeichert = gespeicherterWert(activeLibrary?.config)
  const gespeicherterMindest = 'wert' in gespeichert ? gespeichert.wert : null
  const [wert, setWert] = useState<Freigabe>(gespeicherterMindest ?? FREIGABE_VORGABE)

  useEffect(() => {
    if (gespeicherterMindest) setWert(gespeicherterMindest)
  }, [gespeicherterMindest])

  if (!activeLibrary) return <NoLibrarySelected />

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    await patchConfig({ mindestFreigabe: wert }, 'Mindest-Freigabe aktualisiert')
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <Card>
        <CardContent className="space-y-3 pt-6">
          <div className="space-y-1">
            <h4 className="text-base font-medium">Mindest-Freigabe der Dateien</h4>
            <p className="text-sm text-muted-foreground">
              Wer zum Kreis gehört, bestimmt die Library. Die Freigabe sagt, ob eine Datei den Kreis
              verlassen darf. Jede Datei bekommt ihre Freigabe im Dialog „Aufbereiten &amp; Publizieren“,
              wenn ihr erster Twin entsteht; dort geht es nur strenger als hier eingestellt. Dateien ohne
              Angabe gelten als „{FREIGABE_LABEL.oeffentlich}“.
            </p>
          </div>
          {'fehler' in gespeichert ? (
            <p className="text-sm text-destructive">Gespeicherter Wert unlesbar: {gespeichert.fehler}</p>
          ) : null}
          <FreigabeAuswahl
            idPrefix="mindest-freigabe"
            wert={wert}
            wahl={waehlbareFreigaben(FREIGABE_VORGABE)}
            onChange={setWert}
            disabled={isLoading}
          />
        </CardContent>
      </Card>
      {gespeicherterMindest && gespeicherterMindest !== FREIGABE_VORGABE ? (
        <LockerereDateienListe libraryId={activeLibrary.id} mindest={gespeicherterMindest} />
      ) : null}
      <SaveRow isLoading={isLoading} isDirty={wert !== gespeicherterMindest} />
    </form>
  )
}
