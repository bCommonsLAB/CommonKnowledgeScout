/**
 * @fileoverview Einstellungen → Veröffentlichung: „Sprachfassungen" (ADR 0013).
 *
 * @description
 * Alle Texte, die die Library Besuchern zeigt — Name, Galerie, Story, Mitreden,
 * Chat, Facetten, Wörterbuch-Werte, Antwortarten — mit Grundtext und der
 * Fassung der gewählten Oberflächensprache. Leere Fassung = Besucher sehen
 * den Grundtext. Speichern ändert nur Fassungen. Ganze Library auf einmal
 * übersetzen: Brücke `bibliothek_texte_uebersetzen`.
 *
 * @module components/settings
 */

'use client'

import React, { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from '@ks/ui'
import { SUPPORTED_LOCALES, type Locale } from '@ks/i18n'
import { useActiveLibraryId } from '@ks/shell/react'
import { useTextFassungen, type FassungZeileDto } from '@/components/settings/hooks/use-text-fassungen'

const SPRACHEN: Record<Locale, string> = { en: 'English', de: 'Deutsch', it: 'Italiano', fr: 'Français', es: 'Español' }

/** Abschnitt eines Orts: `gallery.headline` → „gallery", `facetten.themes.werte.x.label` → „facetten.themes". */
function abschnitt(ort: string): string {
  const teile = ort.split('.')
  if (teile.length === 1) return 'library'
  if (teile[0] === 'facetten' || teile[0] === 'bezeichnungen') return `${teile[0]}.${teile[1]}`
  return teile[0]
}

function Zeile({ zeile, wert, onChange }: { zeile: FassungZeileDto; wert: string; onChange: (v: string) => void }) {
  const lang = zeile.text.length > 80
  const Feld = lang ? Textarea : Input
  return (
    <div className="grid gap-1 md:grid-cols-2 md:gap-3" data-fassung-ort={zeile.ort}>
      <div className="min-w-0">
        <Label className="text-xs text-muted-foreground">{zeile.ort}</Label>
        <p className="text-sm whitespace-pre-wrap break-words">{zeile.text}</p>
      </div>
      <Feld value={wert} placeholder="leer = Grundtext" onChange={(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value)} />
    </div>
  )
}

export function TextFassungenForm() {
  const libraryId = useActiveLibraryId()
  const [sprache, setSprache] = useState<Locale>('de')
  const { zeilen, entwurf, setze, geaendert, speichere, laedt, speichert, fehler } = useTextFassungen(libraryId ?? null, sprache)
  const gruppen = useMemo(() => {
    const map = new Map<string, FassungZeileDto[]>()
    for (const z of zeilen) map.set(abschnitt(z.ort), [...(map.get(abschnitt(z.ort)) ?? []), z])
    return [...map.entries()]
  }, [zeilen])
  const anzahl = Object.keys(geaendert).length

  async function onSpeichern() {
    try {
      const n = await speichere()
      toast.success(n === 0 ? 'Nichts geändert' : `${n} Fassungen gespeichert`)
    } catch (error) {
      toast.error(`Speichern fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  return (
    <section className="space-y-4" data-text-fassungen>
      <div>
        <h4 className="text-base font-medium">Sprachfassungen der Library-Texte</h4>
        <p className="text-sm text-muted-foreground">
          Besucher sehen die Fassung ihrer Oberflächensprache; ist sie leer, den Grundtext. Werte und Adressen
          (Filter, Links) bleiben in allen Sprachen gleich. Alles auf einmal übersetzen lässt sich über die
          Brücke (<code>bibliothek_texte_uebersetzen</code>).
        </p>
      </div>
      <div className="flex items-center gap-3">
        <Label htmlFor="fassung-sprache">Sprache</Label>
        <Select value={sprache} onValueChange={(v) => setSprache(v as Locale)}>
          <SelectTrigger id="fassung-sprache" className="w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            {SUPPORTED_LOCALES.map((l) => <SelectItem key={l} value={l}>{SPRACHEN[l]}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button type="button" onClick={onSpeichern} disabled={speichert || laedt || anzahl === 0}>
          {speichert ? 'Speichert…' : anzahl > 0 ? `${anzahl} Änderungen speichern` : 'Speichern'}
        </Button>
      </div>
      {fehler && <p className="text-sm text-destructive">{fehler}</p>}
      {laedt ? <p className="text-sm text-muted-foreground">Lädt…</p> : zeilen.length === 0 ? (
        <p className="text-sm text-muted-foreground">Die Library hat noch keine Texte für Besucher.</p>
      ) : gruppen.map(([name, liste]) => (
        <fieldset key={name} className="space-y-3 rounded-md border p-3">
          <legend className="px-1 text-sm font-medium">{name}</legend>
          {liste.map((z) => <Zeile key={z.ort} zeile={z} wert={entwurf[z.ort] ?? ''} onChange={(v) => setze(z.ort, v)} />)}
        </fieldset>
      ))}
    </section>
  )
}
