"use client"

/** Schalter: Fragefeld und Story-Knopf auf der Detailseite (`gallery.showDetailQuestions`). */

import { FormControl, FormDescription, FormField, FormItem, FormLabel, Switch } from '@ks/ui'
import { useTranslation } from '@ks/i18n/react'
import type { UseFormReturn } from 'react-hook-form'
import type { z } from 'zod'
import type { chatFormSchema } from './hooks/use-chat-form'

export function DetailFragenField({ form }: { form: UseFormReturn<z.infer<typeof chatFormSchema>> }) {
  const { t } = useTranslation()
  return (
    <FormField
      control={form.control}
      name="gallery.showDetailQuestions"
      render={({ field }) => (
        <FormItem className="flex flex-row items-center justify-between gap-4 rounded-lg border p-4">
          <div className="space-y-0.5">
            <FormLabel>{t('settings.chatForm.detailFragen')}</FormLabel>
            <FormDescription>{t('settings.chatForm.detailFragenDescription')}</FormDescription>
          </div>
          <FormControl>
            <Switch checked={field.value} onCheckedChange={field.onChange} />
          </FormControl>
        </FormItem>
      )}
    />
  )
}
