'use client'

/**
 * Welle BR7: Aktion „In eine andere Library kopieren …“ im Kopf der
 * Datei-Vorschau. Gibt die Quelle samt Aufbereitung als KOPIE in eine
 * Library, in der die Person mitredet (z. B. vom Ich- in den Wir-Raum).
 * Sichtbar nur, wenn es mindestens ein Ziel gibt; zuerst der Plan, dann
 * ausfuehren. Kennt kein Storage-Backend — alles laeuft ueber die Route.
 */

import * as React from 'react'
import { Copy } from 'lucide-react'
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input, Label } from '@ks/ui'
import { kopiePlanAlsZeilen, type PlanZeile } from '@/lib/uebergabe/kopie-plan-text'
import type { TransferErgebnis } from '@/lib/shadow-twin/transfer-family'
import { useInLibraryKopieren } from './use-in-library-kopieren'

const ZEICHEN: Record<PlanZeile['art'], string> = { mit: '✓', ohne: '–', hinweis: 'ℹ' }

function Plan({ zeilen }: { zeilen: PlanZeile[] }) {
  return (
    <ul className="space-y-1 text-xs" aria-label="Plan der Kopie">
      {zeilen.map((z) => (
        <li key={z.text} className="flex gap-2"><span aria-hidden="true">{ZEICHEN[z.art]}</span><span>{z.text}</span></li>
      ))}
    </ul>
  )
}

function Fertig({ ergebnis }: { ergebnis: TransferErgebnis }) {
  const fehler = ergebnis.schritte.filter((s) => s.status === 'fehler')
  return (
    <div className="space-y-2 text-xs" role="status">
      {fehler.length === 0
        ? <p className="font-medium text-green-700">Kopiert nach „{ergebnis.plan.ziel.libraryName}“: {ergebnis.plan.ziel.pfad}</p>
        : <p className="font-medium text-destructive">Teilweise kopiert — {fehler.map((s) => `${s.schritt}: ${s.detail ?? 'Fehler'}`).join('; ')}</p>}
      <p>Offen:</p>
      <ul className="list-disc pl-4">{ergebnis.offen.map((o) => <li key={o}>{o}</li>)}</ul>
    </div>
  )
}

export function InLibraryKopierenKnopf({ libraryId, sourceId }: { libraryId: string; sourceId: string }) {
  const { ziele, stand, rufe, zuruecksetzen } = useInLibraryKopieren(libraryId, sourceId)
  const [offen, setOffen] = React.useState(false)
  const [ziel, setZiel] = React.useState('')
  const [ordner, setOrdner] = React.useState('')
  if (ziele === null || ziele.length === 0) return null
  const laeuft = stand.art === 'laeuft'
  const aendern = (f: () => void) => { f(); zuruecksetzen() }

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOffen(true)} aria-label="In eine andere Library kopieren">
        <Copy className="h-4 w-4 mr-2" />
        Kopieren nach …
      </Button>
      <Dialog open={offen} onOpenChange={(o) => { setOffen(o); if (!o) zuruecksetzen() }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>In eine andere Library kopieren</DialogTitle>
            <DialogDescription>
              Die Quelle geht samt Transkript und Transformationen als Kopie in eine Library, in der du mitredest. Das Original bleibt hier.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="kopie-ziel">Ziel-Library</Label>
              <select id="kopie-ziel" className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={ziel}
                onChange={(e) => aendern(() => setZiel(e.target.value))}>
                <option value="" disabled>Library wählen …</option>
                {ziele.map((z) => <option key={z.id} value={z.id}>{z.name}{z.rolle === 'co-creator' ? ' (Co-Creator)' : ''}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="kopie-ordner">Ordner in der Ziel-Library (leer = oberste Ebene)</Label>
              <Input id="kopie-ordner" value={ordner} placeholder="z. B. Interviews/2026" onChange={(e) => aendern(() => setOrdner(e.target.value))} />
            </div>
            {stand.art === 'plan' ? <Plan zeilen={kopiePlanAlsZeilen(stand.ergebnis.plan)} /> : null}
            {stand.art === 'fertig' ? <Fertig ergebnis={stand.ergebnis} /> : null}
            {stand.art === 'fehler' ? <p className="text-xs text-destructive" role="alert">{stand.fehler}</p> : null}
          </div>
          <DialogFooter>
            {stand.art === 'fertig' ? (
              <Button onClick={() => setOffen(false)}>Schließen</Button>
            ) : stand.art === 'plan' ? (
              <Button onClick={() => void rufe(ziel, ordner, false)} disabled={laeuft}>Jetzt kopieren</Button>
            ) : (
              <Button onClick={() => void rufe(ziel, ordner, true)} disabled={laeuft || ziel === ''}>
                {stand.art === 'laeuft' ? (stand.was === 'kopieren' ? 'Kopiert …' : 'Prüft …') : 'Plan zeigen'}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
