'use client'

/**
 * Welle BR4: Knoepfe „Seite pruefen“ und „Seite veroeffentlichen“ in der
 * Datei-Vorschau einer Website-Seite (detailViewType website). Sichtbar nur
 * fuer Besitzerin und Co-Creators (Stufe mitgestalten); Leserinnen sehen
 * nichts. Die Befunde stehen im Klartext darunter; nach dem Veroeffentlichen
 * der Link auf die Seite.
 */

import * as React from 'react'
import { Button } from '@ks/ui'
import { CheckCircle2, AlertTriangle, XCircle, Info } from 'lucide-react'
import { befundeAlsZeilen, type BefundZeile } from '@/lib/website-seite/befunde-text'
import { useWebsiteSeite, type SeiteStand } from './use-website-seite'

const SYMBOL: Record<BefundZeile['art'], React.ReactNode> = {
  fehler: <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-label="Fehler" />,
  warnung: <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-label="Warnung" />,
  hinweis: <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="Hinweis" />,
  ok: <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-green-600" aria-label="in Ordnung" />,
}

function Zeilen({ zeilen }: { zeilen: BefundZeile[] }) {
  return (
    <ul className="space-y-1 text-xs">
      {zeilen.map((z, i) => (
        <li key={`${i}-${z.text}`} className="flex gap-2">{SYMBOL[z.art]}<span>{z.text}</span></li>
      ))}
    </ul>
  )
}

function Anzeige({ stand, onTrotzdem }: { stand: SeiteStand; onTrotzdem: () => void }) {
  if (stand.art === 'fehler') return <p className="text-xs text-destructive" role="alert">{stand.fehler}</p>
  if (stand.art === 'geprueft') return <Zeilen zeilen={befundeAlsZeilen(stand.pruefung)} />
  if (stand.art !== 'ergebnis') return null
  const e = stand.ergebnis
  if (e.stand === 'abgebrochen') {
    const nurWarnungen = e.pruefung.fehler.length === 0 && e.pruefung.warnungen.length > 0
    return (
      <div className="space-y-2" role="alert">
        <p className="text-xs font-medium text-destructive">Nicht veröffentlicht: {e.grund}</p>
        <Zeilen zeilen={befundeAlsZeilen(e.pruefung)} />
        {nurWarnungen ? <Button size="sm" variant="outline" onClick={onTrotzdem}>Trotz Warnungen veröffentlichen</Button> : null}
      </div>
    )
  }
  return (
    <div className="space-y-1 text-xs" role="status">
      <p className="font-medium text-green-700">Die Seite ist veröffentlicht.</p>
      {e.bilderVeroeffentlicht.length > 0 ? <p>Mitveröffentlichte Bilder: {e.bilderVeroeffentlicht.join(', ')}.</p> : null}
      {e.adresse ? (
        <p><a className="mr-4 text-primary underline" href={e.adresse} target="_blank" rel="noopener noreferrer">Seite ansehen ({e.adresse})</a><a className="text-primary underline" href={`${e.adresse}?ansicht=fremde`} target="_blank" rel="noopener noreferrer">So sehen es Fremde</a></p>
      ) : null}
      {e.hinweis ? <p className="text-muted-foreground">{e.hinweis}</p> : null}
    </div>
  )
}

export function WebsiteSeiteKnoepfe({ libraryId, sourceId }: { libraryId: string; sourceId: string }) {
  const { darf, stand, pruefen, veroeffentlichen } = useWebsiteSeite(libraryId, sourceId)
  if (!darf) return null
  const laeuft = stand.art === 'laeuft'
  return (
    <section className="mb-3 space-y-2 rounded border border-primary/40 bg-primary/5 p-3" aria-label="Website-Seite veröffentlichen">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={pruefen} disabled={laeuft}>
          {laeuft && stand.was === 'pruefen' ? 'Prüft…' : 'Seite prüfen'}
        </Button>
        <Button size="sm" onClick={() => veroeffentlichen(false)} disabled={laeuft}>
          {laeuft && stand.was === 'veroeffentlichen' ? 'Veröffentlicht…' : 'Seite veröffentlichen'}
        </Button>
        <span className="text-xs text-muted-foreground">Bilder aus web/images/ werden bei Bedarf mitveröffentlicht.</span>
      </div>
      <Anzeige stand={stand} onTrotzdem={() => veroeffentlichen(true)} />
    </section>
  )
}
