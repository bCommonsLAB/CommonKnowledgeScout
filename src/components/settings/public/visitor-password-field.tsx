"use client"

/**
 * Besucher-Passwort im Formular „Öffentlich": Schalter und Passwortfeld.
 *
 * Schliesst sich mit „Auf der Startseite anzeigen" und „Zugriff nur für
 * freigegebene Benutzer" aus (dieselbe Regel prueft der Server). Einschalten
 * nimmt die Library von der Startseite; umgekehrt bleibt der Startseiten-
 * Schalter gesperrt, damit niemand den Schutz nebenbei aufhebt.
 *
 * Gespeichert wird nur ein Pruefwert: Das Passwort laesst sich neu setzen,
 * nicht nachlesen.
 */

import * as React from "react"
import { useState } from "react"
import type { UseFormReturn } from "react-hook-form"
import { Eye, EyeOff } from "lucide-react"
import {
  Button, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage, Input, Switch,
} from "@ks/ui"
import type { PublicFormValues } from "@/components/settings/public/public-form"

interface VisitorPasswordFieldProps {
  form: UseFormReturn<PublicFormValues>
  /** Auf dem Server ist schon ein Passwort hinterlegt. */
  passwordSet: boolean
}

export function VisitorPasswordField({ form, passwordSet }: VisitorPasswordFieldProps): React.ReactElement {
  const [sichtbar, setSichtbar] = useState(false)
  const an = form.watch("passwordProtected")
  const requiresAuth = form.watch("requiresAuth")

  return (
    <div className="space-y-4 rounded-lg border p-4">
      <FormField
        control={form.control}
        name="passwordProtected"
        render={({ field }) => (
          <FormItem className="flex flex-row items-center justify-between">
            <div className="space-y-0.5">
              <FormLabel className="text-base">Mit Passwort schützen</FormLabel>
              <FormDescription>
                {requiresAuth
                  ? "Nicht zusammen mit „Zugriff nur für freigegebene Benutzer“ möglich. Schalten Sie das zuerst aus."
                  : "Wer den Link kennt, braucht zusätzlich das Passwort, aber keine Anmeldung. Der Zugang gilt 30 Tage je Gerät. Die Library erscheint dann nicht auf der Startseite. Sie und die Mitglieder brauchen angemeldet kein Passwort."}
              </FormDescription>
            </div>
            <FormControl>
              <Switch
                checked={field.value}
                disabled={requiresAuth && !field.value}
                onCheckedChange={(wert) => {
                  field.onChange(wert)
                  if (wert) form.setValue("showOnHomepage", false, { shouldDirty: true })
                  else form.setValue("password", "", { shouldDirty: true, shouldValidate: true })
                }}
              />
            </FormControl>
          </FormItem>
        )}
      />
      {an && (
        <FormField
          control={form.control}
          name="password"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{passwordSet ? "Neues Passwort" : "Passwort"}</FormLabel>
              <div className="flex gap-2">
                <FormControl>
                  <Input
                    type={sichtbar ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder={passwordSet ? "Leer lassen, um das Passwort zu behalten" : "Mindestens 8 Zeichen"}
                    {...field}
                  />
                </FormControl>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label={sichtbar ? "Passwort verbergen" : "Passwort anzeigen"}
                  onClick={() => setSichtbar(!sichtbar)}
                >
                  {sichtbar ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
              </div>
              <FormDescription>
                {passwordSet
                  ? "Ein Passwort ist gesetzt. Es lässt sich nicht nachlesen, nur ersetzen. Mit einem neuen Passwort müssen alle Besucher es neu eingeben."
                  : "Notieren Sie das Passwort: Nach dem Speichern lässt es sich nicht mehr nachlesen, nur ersetzen."}
                {" "}Bilder und PDFs im öffentlichen Speicher bleiben über ihre genaue Adresse abrufbar.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
      )}
    </div>
  )
}
