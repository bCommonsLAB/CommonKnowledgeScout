"use client"

/**
 * Dialog „Beleg erfassen" / „Beleg bearbeiten" (Welle K6, Figma E). Geprüft
 * wird mit demselben Schema wie auf dem Server. Die Rechnung als Datei ist
 * noch nicht gebaut: Das Feld steht da, ausgegraut.
 */

import { useEffect, useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
  Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage, Input, Label,
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@ks/ui"
import { ERLAUBTE_VERTEILUNG, type BelegEingabe } from "@/lib/belege/beleg-schema"
import { BELEG_ARTEN, type BelegArt, type BelegVerteilung, type Kostenbeleg } from "@/types/kostenbeleg"
import { BelegBetragFelder } from "./beleg-betrag-felder"
import { belegFormularSchema, belegZuFormular, formularZuEingabe, verteilungFuerArt, type BelegFormularWerte } from "./beleg-form-schema"
import { ART_NAMEN, VERTEILUNG_NAMEN } from "./belege-texte"

interface BelegFormularDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** null = anlegen */
  beleg: Kostenbeleg | null
  onSubmit: (eingabe: BelegEingabe) => Promise<void>
}

const VERTEILUNG_HINWEIS: Record<BelegVerteilung, string> = {
  nach_platz: "Der Betrag wird jeden Monat im Verhältnis des belegten Platzes auf die Libraries verteilt.",
  nur_intern: "Erfasst, aber weder verteilt noch öffentlich gezeigt.",
  nur_abgleich: "Wird nie verteilt. Bei Sprachmodellen: Gegenprobe zu dem, was je Frage und je Dokument gemessen ist.",
}

export function BelegFormularDialog({ open, onOpenChange, beleg, onSubmit }: BelegFormularDialogProps) {
  const [serverFehler, setServerFehler] = useState<string | null>(null)
  const [speichert, setSpeichert] = useState(false)
  const form = useForm<BelegFormularWerte>({ resolver: zodResolver(belegFormularSchema), defaultValues: belegZuFormular(beleg) })

  useEffect(() => {
    if (open) {
      form.reset(belegZuFormular(beleg))
      setServerFehler(null)
    }
  }, [open, beleg, form])

  const art = form.watch("art")
  const verteilung = form.watch("verteilung")

  const artGewaehlt = (neu: BelegArt) => {
    form.setValue("art", neu)
    // Sprachmodelle und Arbeit lassen genau eine Verteilung zu — sichtbar gesetzt, nicht still beim Speichern.
    form.setValue("verteilung", verteilungFuerArt(neu, form.getValues("verteilung")))
    if (neu !== "arbeit") form.setValue("erfassung", "betrag")
  }

  const absenden = async (werte: BelegFormularWerte) => {
    setSpeichert(true)
    setServerFehler(null)
    try {
      await onSubmit(formularZuEingabe(werte))
      onOpenChange(false)
    } catch (error) {
      console.error("[BelegFormularDialog] Speichern fehlgeschlagen:", error)
      setServerFehler(error instanceof Error ? error.message : String(error))
    } finally {
      setSpeichert(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{beleg ? `Beleg „${beleg.bezeichnung}“ bearbeiten` : "Beleg erfassen"}</DialogTitle>
          <DialogDescription>
            Monatskosten kommen nur aus Belegen. Ein Beleg über mehrere Monate wird gleichmäßig auf seine Monate verteilt.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(absenden)} className="space-y-4">
            <FormField control={form.control} name="bezeichnung" render={({ field }) => (
              <FormItem>
                <FormLabel>Bezeichnung</FormLabel>
                <FormControl><Input {...field} placeholder="z. B. Datenbank-Anbieter, Jahresrechnung" /></FormControl>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={form.control} name="art" render={({ field }) => (
              <FormItem>
                <FormLabel>Art</FormLabel>
                <Select value={field.value} onValueChange={(wert) => artGewaehlt(wert as BelegArt)}>
                  <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                  <SelectContent>
                    {BELEG_ARTEN.map((a) => <SelectItem key={a} value={a}>{ART_NAMEN[a]}</SelectItem>)}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )} />
            <BelegBetragFelder form={form} />
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={form.control} name="von" render={({ field }) => (
                <FormItem>
                  <FormLabel>Zeitraum von</FormLabel>
                  <FormControl><Input {...field} type="date" /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="bis" render={({ field }) => (
                <FormItem>
                  <FormLabel>Zeitraum bis</FormLabel>
                  <FormControl><Input {...field} type="date" /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
            </div>
            <FormField control={form.control} name="verteilung" render={({ field }) => (
              <FormItem>
                <FormLabel>Verteilung</FormLabel>
                <Select value={field.value} onValueChange={field.onChange} disabled={ERLAUBTE_VERTEILUNG[art].length === 1}>
                  <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                  <SelectContent>
                    {ERLAUBTE_VERTEILUNG[art].map((v) => <SelectItem key={v} value={v}>{VERTEILUNG_NAMEN[v]}</SelectItem>)}
                  </SelectContent>
                </Select>
                <FormDescription>{VERTEILUNG_HINWEIS[verteilung]}</FormDescription>
                <FormMessage />
              </FormItem>
            )} />
            <div className="space-y-2">
              <Label htmlFor="beleg-rechnung" className="text-muted-foreground">Rechnung (Datei, optional) — folgt</Label>
              <Input id="beleg-rechnung" type="file" disabled />
              <p className="text-xs text-muted-foreground">Das Ablegen der Rechnung ist noch nicht gebaut. Rechnungsdateien werden nie öffentlich sein.</p>
            </div>
            {serverFehler && <p className="text-sm text-destructive" role="alert">{serverFehler}</p>}
            <DialogFooter className="flex-row justify-end gap-2 sm:justify-end">
              <Button type="button" variant="outline" className="whitespace-nowrap" onClick={() => onOpenChange(false)} disabled={speichert}>Abbrechen</Button>
              <Button type="submit" className="whitespace-nowrap" disabled={speichert}>{speichert ? "Wird gespeichert…" : beleg ? "Speichern" : "Erfassen"}</Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
