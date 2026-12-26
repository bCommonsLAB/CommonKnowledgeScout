'use client'

/**
 * Dialog vor dem Loeschen: prueft zuerst, was es zu den Dateien gibt, fragt je
 * Art weiterer Spuren (Vorgabe: nicht angehakt) und sagt danach, was weg ist und
 * was blieb. Fuer Einzeldatei, Mehrfachauswahl, Ordner und Reste geloeschter
 * Dateien. Kennt keinen Speicher; alles laeuft ueber die Server-Routen.
 */
import * as React from 'react'
import { Button, Checkbox, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Label } from '@ks/ui'
import { BLEIBT_IMMER, spurFolge, spurName, spurSatz, type SpurArt, type SpurenVorschau } from '@/lib/quelle-loeschen/spuren-arten'
import { ausserhalbSaetze, fasseZusammen, selbstverstaendliches } from './loesch-texte'
import type { LoeschAntwort } from './quelle-loeschen-request'

export interface LoeschAuftrag {
  /** Was geloescht werden soll, z. B. „Bericht.pdf“ oder „3 Dateien“. */
  was: string
  /** Rest einer Datei, die im Speicher schon fehlt. */
  dateiSchonWeg?: boolean
  pruefe: () => Promise<SpurenVorschau>
  loesche: (mitloeschen: SpurArt[]) => Promise<LoeschAntwort[]>
}

type Stand =
  | { art: 'prueft' }
  | { art: 'fehler'; text: string }
  | { art: 'frage' | 'loescht'; vorschau: SpurenVorschau }
  | { art: 'fertig'; vorschau: SpurenVorschau; antworten: LoeschAntwort[] }

const Liste = ({ titel, saetze, rot = false }: { titel: string; saetze: string[]; rot?: boolean }) => saetze.length === 0 ? null : (
  <section className={rot ? 'text-destructive' : undefined}>
    <h3 className="font-medium">{titel}</h3>
    <ul className="list-disc space-y-0.5 pl-5">{saetze.map((s) => <li key={s} className="break-words">{s}</li>)}</ul>
  </section>
)

function Frage({ vorschau: v, dateiSchonWeg, gewaehlt, gesperrt, onWahl }: {
  vorschau: SpurenVorschau; dateiSchonWeg: boolean; gewaehlt: ReadonlySet<SpurArt>; gesperrt: boolean; onWahl: (art: SpurArt, an: boolean) => void
}) {
  if (v.gesperrt) return <p role="alert" className="text-destructive">{v.gesperrt}</p>
  return (
    <>
      <Liste titel="Verschwindet immer mit" saetze={selbstverstaendliches(v, dateiSchonWeg)} />
      {v.weitere.length > 0 ? (
        <fieldset className="space-y-2 rounded-md border p-3" disabled={gesperrt}>
          <legend className="px-1 font-medium">Es gibt weitere Spuren. Mitlöschen?</legend>
          {v.weitere.map((w) => (
            <div key={w.art} className="flex items-start gap-2">
              <Checkbox id={`spur-${w.art}`} className="mt-0.5" checked={gewaehlt.has(w.art)} disabled={gesperrt} aria-describedby={`spur-${w.art}-folge`} onCheckedChange={(an) => onWahl(w.art, an === true)} />
              <div>
                <Label htmlFor={`spur-${w.art}`} className="font-normal leading-snug">{spurSatz(w, v.dateien)} Mitlöschen?</Label>
                <p id={`spur-${w.art}-folge`} className="text-xs text-muted-foreground">{spurFolge(w.art)}</p>
              </div>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">Ohne Haken bleibt es stehen.</p>
        </fieldset>
      ) : v.nichtPruefbar.length === 0 ? <p>Weitere Spuren wurden nicht gefunden.</p> : null}
      <Liste titel="Bleibt stehen: Sammeldateien, die den Text enthalten" saetze={v.sammeldateien.map((s) => `${s.name} (${s.ort})`)} />
      <Liste titel="Lässt sich nicht prüfen oder bleibt" saetze={[...v.nichtPruefbar.map((n) => `${spurName(n.art)}: ${n.grund}`), ...v.hinweise, ...BLEIBT_IMMER]} />
      <Liste titel="Außerhalb von KnowledgeScout" saetze={ausserhalbSaetze(v.papierkorb, dateiSchonWeg)} />
    </>
  )
}

function Fertig({ vorschau, antworten, dateiSchonWeg }: { vorschau: SpurenVorschau; antworten: LoeschAntwort[]; dateiSchonWeg: boolean }) {
  const z = fasseZusammen(antworten)
  return (
    <div role="status" className="space-y-3">
      <Liste titel="Nicht entfernt" saetze={z.fehler} rot />
      <Liste titel="Weg" saetze={z.weg} />
      <Liste titel="Geblieben" saetze={z.geblieben} />
      <Liste titel="Lässt sich nicht prüfen oder bleibt" saetze={[...z.hinweise, ...(z.weg.length > 0 ? BLEIBT_IMMER : [])]} />
      <Liste titel="Außerhalb von KnowledgeScout" saetze={z.weg.length > 0 ? ausserhalbSaetze(vorschau.papierkorb, dateiSchonWeg) : []} />
    </div>
  )
}

/** Nur einhaengen, solange es einen Auftrag gibt: Jeder beginnt mit frischer Pruefung ohne Haken. `gelaufen`: Es wurde geloescht oder versucht. */
export function LoeschDialog({ auftrag, onSchliessen }: { auftrag: LoeschAuftrag; onSchliessen: (gelaufen: boolean) => void }) {
  const [stand, setStand] = React.useState<Stand>({ art: 'prueft' })
  const [gewaehlt, setGewaehlt] = React.useState<ReadonlySet<SpurArt>>(new Set())
  const dateiSchonWeg = auftrag.dateiSchonWeg === true

  React.useEffect(() => {
    let aktuell = true
    auftrag.pruefe().then(
      (vorschau) => { if (aktuell) setStand({ art: 'frage', vorschau }) },
      (error: unknown) => { if (aktuell) setStand({ art: 'fehler', text: error instanceof Error ? error.message : String(error) }) },
    )
    return () => { aktuell = false }
  }, [auftrag])

  const loesche = async (vorschau: SpurenVorschau) => {
    setStand({ art: 'loescht', vorschau })
    try {
      setStand({ art: 'fertig', vorschau, antworten: await auftrag.loesche([...gewaehlt]) })
    } catch (error) {
      setStand({ art: 'fehler', text: error instanceof Error ? error.message : String(error) })
    }
  }
  const titel = stand.art === 'fertig' ? fasseZusammen(stand.antworten).titel : `${auftrag.was} löschen?`
  const schliesse = () => { if (stand.art !== 'loescht') onSchliessen(stand.art === 'fertig') }
  const vorschau = stand.art === 'frage' || stand.art === 'loescht' ? stand.vorschau : null

  return (
    <Dialog open onOpenChange={(offen) => { if (!offen) schliesse() }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="break-words">{titel}</DialogTitle>
          <DialogDescription>
            {stand.art === 'prueft' ? 'Ich prüfe, was es dazu gibt …' : stand.art === 'loescht' ? 'Wird gelöscht …'
              : stand.art === 'frage' ? 'Das lässt sich hier nicht rückgängig machen.' : stand.art === 'fehler' ? 'Das hat nicht geklappt.' : 'Das ist das Ergebnis.'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          {vorschau ? (
            <Frage vorschau={vorschau} dateiSchonWeg={dateiSchonWeg} gewaehlt={gewaehlt} gesperrt={stand.art === 'loescht'} onWahl={(art, an) => setGewaehlt((vorher) => {
              const neu = new Set(vorher)
              if (an) neu.add(art)
              else neu.delete(art)
              return neu
            })} />
          ) : null}
          {stand.art === 'fehler' ? <p role="alert" className="text-destructive">{stand.text}</p> : null}
          {stand.art === 'fertig' ? <Fertig vorschau={stand.vorschau} antworten={stand.antworten} dateiSchonWeg={dateiSchonWeg} /> : null}
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={stand.art === 'loescht'} onClick={schliesse}>{stand.art === 'fertig' || stand.art === 'fehler' ? 'Schließen' : 'Abbrechen'}</Button>
          {vorschau && !vorschau.gesperrt ? <Button variant="destructive" disabled={stand.art === 'loescht'} onClick={() => void loesche(vorschau)}>{gewaehlt.size > 0 ? 'Mit Auswahl löschen' : 'Löschen'}</Button> : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
