"use client"

/**
 * Schalter „Website über den Link sichtbar" (Welle BR8, Owner-Entscheid
 * 21.12.2026) im Formular „Öffentlich". Nur bei NICHT oeffentlicher Library
 * mit eingeschalteter Website sinnvoll — das Formular zeigt ihn nur dann.
 * Dieses Formular gehoert dem Owner; Co-Creators haben denselben Schalter unter
 * „Website freigeben“ (`website-freigabe-form.tsx`, 25.12.2026).
 */

import * as React from "react"
import type { Control, FieldValues, Path } from "react-hook-form"
import { FormControl, FormDescription, FormField, FormItem, FormLabel, Switch } from "@ks/ui"

export function SiteLinkVisibleField<T extends FieldValues & { siteLinkVisible: boolean }>(
  { control, slugName }: { control: Control<T>; slugName: string },
): React.ReactElement {
  return (
    <FormField
      control={control}
      name={"siteLinkVisible" as Path<T>}
      render={({ field }) => (
        <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
          <div className="space-y-0.5">
            <FormLabel className="text-base">Website über den Link sichtbar</FormLabel>
            <FormDescription>
              Wer den Link <code className="text-xs">/explore/{slugName}</code> kennt, sieht die Seiten der Website auch ohne Konto — nirgends verzeichnet, nicht in Suchmaschinen. An der Stelle von Fragen, Themen, Dokumentenliste und geschützten Abschnitten steht ein Türschild mit „Zugang anfragen“.{' '}
              <a className="underline" href={`/explore/${encodeURIComponent(slugName)}?ansicht=fremde`} target="_blank" rel="noopener noreferrer">So sehen es Fremde</a>
            </FormDescription>
          </div>
          <FormControl>
            <Switch checked={field.value === true} onCheckedChange={field.onChange} />
          </FormControl>
        </FormItem>
      )}
    />
  )
}
