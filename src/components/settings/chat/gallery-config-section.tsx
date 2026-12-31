"use client"

/**
 * GalleryConfigSection — Wissensgalerie-Einstellungen.
 *
 * Enthält Card-Density, GroupBy-Feld und Facetten-Editor.
 * DetailViewType + SDG liegen seit Welle 3-IV-UX-3a in
 * content-type-section.tsx (eigener Bereich "Inhaltstyp").
 */

import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ks/ui'
import { useTranslation } from '@ks/i18n/react'
import type { UseFormReturn } from "react-hook-form"
import type { chatFormSchema } from "./hooks/use-chat-form"
import type { z } from "zod"
import { DetailFragenField } from './detail-fragen-field'
import { GalerieProfilFields } from './galerie-profil-fields'

interface GalleryConfigSectionProps {
  /** React-Hook-Form Instanz aus useChatForm() */
  form: UseFormReturn<z.infer<typeof chatFormSchema>>
}

/**
 * Section-Komponente für Wissensgalerie-Einstellungen.
 * Rendert Card-Density, GroupBy und Facetten-Editor.
 */
export function GalleryConfigSection({ form }: GalleryConfigSectionProps) {
  const { t } = useTranslation()

  return (
    <div className="space-y-4">
      <div className="border-b pb-2">
        <h3 className="text-lg font-semibold">Wissensgalerie</h3>
        <p className="text-sm text-muted-foreground">
          Wie Besucher Inhalte in der Galerie finden: Darstellung, Gruppierung
          und Filter.
        </p>
      </div>

      <GalerieProfilFields form={form} />
      <DetailFragenField form={form} />

      <FormField
        control={form.control}
        name="gallery.galleryCardDensity"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t('settings.chatForm.galleryCardDensity')}</FormLabel>
            <Select
              value={field.value || 'comfortable'}
              onValueChange={(value) => {
                if (value === 'compact' || value === 'comfortable') {
                  field.onChange(value)
                } else {
                  console.warn('[GalleryConfigSection] Ungültige galleryCardDensity ignoriert:', value)
                }
              }}
            >
              <FormControl>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                <SelectItem value="comfortable">{t('settings.chatForm.galleryCardDensityComfortable')}</SelectItem>
                <SelectItem value="compact">{t('settings.chatForm.galleryCardDensityCompact')}</SelectItem>
              </SelectContent>
            </Select>
            <FormDescription>{t('settings.chatForm.galleryCardDensityDescription')}</FormDescription>
            <FormMessage />
          </FormItem>
        )}
      />

      <FormField
        control={form.control}
        name="gallery.groupByField"
        render={({ field }) => {
          const currentValue = field.value || 'year';
          const facets = form.watch("gallery.facets") || [];
          const stringFacets = facets.filter((f: { type?: string; metaKey?: string }) =>
            f.type === 'string' && f.metaKey && f.metaKey.length > 0
          );

          return (
            <FormItem>
              <FormLabel>{t('settings.chatForm.galleryGroupBy')}</FormLabel>
              <Select
                value={currentValue}
                onValueChange={(value) => {
                  if (!value || value === '') {
                    return;
                  }
                  field.onChange(value);
                }}
              >
                <FormControl>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value="none">{t('settings.chatForm.groupByNone')}</SelectItem>
                  <SelectItem value="year">{t('settings.chatForm.groupByYear')}</SelectItem>
                  {stringFacets.map((facet: { metaKey: string; label?: string }) => (
                    <SelectItem key={facet.metaKey} value={facet.metaKey}>
                      {facet.label || facet.metaKey}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormDescription>
                {t('settings.chatForm.galleryGroupByDescription')}
              </FormDescription>
              <FormMessage />
            </FormItem>
          );
        }}
      />

      {/* Default-Sortierung: Feld + Richtung. Gilt innerhalb der Gruppen
          (z.B. pro Jahr) bzw. fuer die flache Liste. `upsertedAt` = bisheriges
          Verhalten (zuletzt aktualisiert zuerst). */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField
          control={form.control}
          name="gallery.defaultSortField"
          render={({ field }) => {
            const facets = form.watch("gallery.facets") || [];
            const sortableFacets = facets.filter((f: { type?: string; metaKey?: string }) =>
              !!f.metaKey && f.metaKey.length > 0 &&
              (f.type === 'string' || f.type === 'number' || f.type === 'date')
            );
            return (
              <FormItem>
                <FormLabel>
                  {t('settings.chatForm.gallerySortField', { defaultValue: 'Sortieren nach' })}
                </FormLabel>
                <Select
                  value={field.value || 'upsertedAt'}
                  onValueChange={(value) => {
                    if (!value) return;
                    field.onChange(value);
                  }}
                >
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="upsertedAt">
                      {t('settings.chatForm.gallerySortStandard', { defaultValue: 'Standard (zuletzt aktualisiert)' })}
                    </SelectItem>
                    {sortableFacets.map((facet: { metaKey: string; label?: string }) => (
                      <SelectItem key={facet.metaKey} value={facet.metaKey}>
                        {facet.label || facet.metaKey}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormDescription>
                  {t('settings.chatForm.gallerySortFieldDescription', {
                    defaultValue: 'Reihenfolge der Karten innerhalb der Gruppen bzw. der Liste (z. B. Datum).',
                  })}
                </FormDescription>
                <FormMessage />
              </FormItem>
            );
          }}
        />

        <FormField
          control={form.control}
          name="gallery.defaultSortDirection"
          render={({ field }) => (
            <FormItem>
              <FormLabel>
                {t('settings.chatForm.gallerySortDirection', { defaultValue: 'Sortierrichtung' })}
              </FormLabel>
              <Select
                value={field.value || 'desc'}
                onValueChange={(value) => {
                  if (value !== 'asc' && value !== 'desc') {
                    console.error('[GalleryConfigSection] Ungültige Sortierrichtung ignoriert:', value);
                    return;
                  }
                  field.onChange(value);
                }}
              >
                <FormControl>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value="desc">
                    {t('settings.chatForm.gallerySortDesc', { defaultValue: 'Absteigend (Neuestes zuerst)' })}
                  </SelectItem>
                  <SelectItem value="asc">
                    {t('settings.chatForm.gallerySortAsc', { defaultValue: 'Aufsteigend (Ältestes zuerst)' })}
                  </SelectItem>
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      <p className="text-xs text-muted-foreground">
        Die Filter (Facetten) übernehmen Sie als Empfehlung im Archiv unter
        „Inhaltstyp“; die Feinjustierung einzelner Facetten liegt unter
        „Erweitert“.
      </p>
    </div>
  )
}
