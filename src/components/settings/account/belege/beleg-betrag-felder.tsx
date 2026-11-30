"use client"

import type { UseFormReturn } from "react-hook-form"
import { FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage, Input, RadioGroup, RadioGroupItem } from "@ks/ui"
import { geld } from "@/lib/verbrauch/admin-darstellung"
import { berechneterBetrag, type BelegFormularWerte } from "./beleg-form-schema"

/**
 * Betrag eines Belegs. Bei „Arbeit" wahlweise Stunden mal Stundensatz: Der
 * gerechnete Betrag wird gezeigt und zusammen mit Stunden und Satz gespeichert.
 */
export function BelegBetragFelder({ form }: { form: UseFormReturn<BelegFormularWerte> }) {
  const art = form.watch("art")
  const erfassung = form.watch("erfassung")
  const nachStunden = art === "arbeit" && erfassung === "stunden"
  const gerechnet = berechneterBetrag({ stunden: form.watch("stunden"), stundensatz: form.watch("stundensatz") })

  return (
    <div className="space-y-4">
      {art === "arbeit" && (
        <FormField control={form.control} name="erfassung" render={({ field }) => (
          <FormItem>
            <FormLabel>Erfassen als</FormLabel>
            <FormControl>
              <RadioGroup value={field.value} onValueChange={field.onChange} className="flex gap-6">
                <label className="flex items-center gap-2 text-sm"><RadioGroupItem value="betrag" /> Betrag</label>
                <label className="flex items-center gap-2 text-sm"><RadioGroupItem value="stunden" /> Stunden × Stundensatz</label>
              </RadioGroup>
            </FormControl>
            <FormMessage />
          </FormItem>
        )} />
      )}
      {nachStunden ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField control={form.control} name="stunden" render={({ field }) => (
            <FormItem>
              <FormLabel>Stunden</FormLabel>
              <FormControl><Input {...field} inputMode="decimal" placeholder="z. B. 12,5" /></FormControl>
              <FormMessage />
            </FormItem>
          )} />
          <FormField control={form.control} name="stundensatz" render={({ field }) => (
            <FormItem>
              <FormLabel>Stundensatz (€)</FormLabel>
              <FormControl><Input {...field} inputMode="decimal" placeholder="z. B. 60" /></FormControl>
              <FormMessage />
            </FormItem>
          )} />
          <p className="text-sm sm:col-span-2">
            Betrag: <strong className="tabular-nums">{gerechnet === null ? "–" : geld(gerechnet, "EUR")}</strong>
            <span className="text-muted-foreground"> — wird mit Stunden und Satz gespeichert</span>
          </p>
        </div>
      ) : (
        <FormField control={form.control} name="betrag" render={({ field }) => (
          <FormItem>
            <FormLabel>Betrag (€)</FormLabel>
            <FormControl><Input {...field} inputMode="decimal" placeholder="z. B. 128,40" /></FormControl>
            <FormDescription>Der Betrag des ganzen Belegs, in Euro. Andere Währungen werden vorerst nicht erfasst.</FormDescription>
            <FormMessage />
          </FormItem>
        )} />
      )}
    </div>
  )
}
