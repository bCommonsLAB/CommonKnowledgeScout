"use client"

/**
 * Freigabe einer Datei wechseln (E16, Welle F4) — im Abschnitt „Freigabe der
 * Datei" des Dialogs „Aufbereiten & Publizieren", wenn die Datei schon einen
 * Twin hat. Der Knopf bietet den anderen Wert an:
 * - „Auf Intern stellen": Rueckfrage mit dem Hinweis, dass oeffentliche
 *   Adressen schon kopiert sein koennen; erst dann loescht der Server.
 * - „Auf Öffentlich stellen": nur, wenn die Mindest-Freigabe der Library es
 *   erlaubt; der Server stoesst den Ingest an, der die Medien nachlaedt.
 * Das Ergebnis (geloeschte Dateien, Ingest-Auftrag, naechster Schritt) steht
 * danach im Abschnitt, Fehler laut.
 */

import * as React from 'react'
import { Button } from '@ks/ui'
import { FREIGABE_LABEL, haeltMindestEin, type Freigabe } from '@/lib/freigabe/freigabe'
import { RUECKFRAGE_ZU_INTERN } from '@/lib/freigabe/freigabe-wechsel'
import { ConfirmActionDialog } from '@/components/shared/confirm-action-dialog'

interface WechselAntwort {
  ergebnis?: unknown
  error?: unknown
  hinweise?: unknown
  medienablage?: { stand?: unknown; geloescht?: unknown; behalten?: unknown; fehler?: unknown }
  lesersicht?: { stand?: unknown; ingestJobId?: unknown; naechsterSchritt?: unknown; hinweis?: unknown }
}

/** Zeilen fuer die Anzeige des Ergebnisses (einfache Sprache). */
export function zeilenDesWechsels(antwort: WechselAntwort, neu: Freigabe): string[] {
  const zeilen = [`Freigabe ist jetzt „${FREIGABE_LABEL[neu]}“.`]
  const m = antwort.medienablage
  if (m && m.stand === 'geprueft') {
    zeilen.push(`Medienablage: ${typeof m.geloescht === 'number' ? m.geloescht : 0} Datei(en) gelöscht` +
      (Array.isArray(m.behalten) && m.behalten.length > 0 ? `, ${m.behalten.length} freigegebene(s) Bild(er) behalten.` : '.'))
  }
  const l = antwort.lesersicht
  if (l?.stand === 'keine' && typeof l.hinweis === 'string') zeilen.push(l.hinweis)
  if (typeof l?.ingestJobId === 'string') zeilen.push(`Ingest-Auftrag gestartet (${l.ingestJobId}); die Lesersicht folgt, sobald er fertig ist.`)
  if (typeof l?.naechsterSchritt === 'string') zeilen.push(l.naechsterSchritt)
  if (Array.isArray(antwort.hinweise)) for (const h of antwort.hinweise) if (typeof h === 'string') zeilen.push(h)
  return zeilen
}

interface FreigabeWechselKnopfProps {
  libraryId: string
  sourceId: string
  aktuell: Freigabe
  mindest: Freigabe
  onGewechselt: () => void
  disabled?: boolean
}

export function FreigabeWechselKnopf({ libraryId, sourceId, aktuell, mindest, onGewechselt, disabled }: FreigabeWechselKnopfProps) {
  const ziel: Freigabe = aktuell === 'intern' ? 'oeffentlich' : 'intern'
  const [laeuft, setLaeuft] = React.useState(false)
  const [meldung, setMeldung] = React.useState<{ art: 'ok' | 'fehler'; zeilen: string[] } | null>(null)

  const wechseln = React.useCallback(async () => {
    setLaeuft(true)
    setMeldung(null)
    try {
      const res = await fetch(`/api/library/${encodeURIComponent(libraryId)}/freigabe/wechsel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceId, freigabe: ziel, bestaetigt: true }),
      })
      const antwort = (await res.json()) as WechselAntwort
      if (!res.ok) throw new Error(typeof antwort.error === 'string' ? antwort.error : `HTTP ${res.status}`)
      setMeldung({ art: 'ok', zeilen: zeilenDesWechsels(antwort, ziel) })
      onGewechselt()
    } catch (err) {
      console.error('[FreigabeWechselKnopf] Wechsel gescheitert:', err)
      setMeldung({ art: 'fehler', zeilen: [`Wechsel gescheitert: ${err instanceof Error ? err.message : String(err)}`] })
    } finally {
      setLaeuft(false)
    }
  }, [libraryId, sourceId, ziel, onGewechselt])

  const meldungAnzeige = meldung ? (
    <ul className={meldung.art === 'fehler' ? 'text-destructive' : 'text-muted-foreground'}>
      {meldung.zeilen.map((z) => <li key={z}>{z}</li>)}
    </ul>
  ) : null

  if (ziel === 'oeffentlich' && !haeltMindestEin(ziel, mindest)) {
    return (
      <div className="space-y-1">
        {meldungAnzeige}
        <p className="text-muted-foreground">
          Diese Library verlangt mindestens „{FREIGABE_LABEL[mindest]}“; zurück auf „Öffentlich“ geht nicht.
        </p>
      </div>
    )
  }

  const knopf = (
    <Button type="button" size="sm" variant={ziel === 'intern' ? 'destructive' : 'outline'} disabled={disabled || laeuft}>
      {laeuft ? 'Wechselt…' : `Auf „${FREIGABE_LABEL[ziel]}“ stellen`}
    </Button>
  )
  return (
    <div className="space-y-2">
      {meldungAnzeige}
      <ConfirmActionDialog
        trigger={knopf}
        title={`Freigabe auf „${FREIGABE_LABEL[ziel]}“ stellen?`}
        description={ziel === 'intern'
          ? RUECKFRAGE_ZU_INTERN
          : 'Die Datei darf den Kreis der Library wieder verlassen. Ist sie publiziert, lädt ein Ingest-Auftrag Bilder, Cover, Anhänge und Original in die Medienablage; bis dahin bleibt sie für Besucher verborgen.'}
        confirmLabel={ziel === 'intern' ? 'Intern stellen und löschen' : 'Öffentlich stellen'}
        destructive={ziel === 'intern'}
        onConfirm={() => { void wechseln() }}
      />
    </div>
  )
}
