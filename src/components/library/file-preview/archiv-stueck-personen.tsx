'use client'

/**
 * @fileoverview „Hochgeladen von … · Aufbereitet von …“ in der Datei-Vorschau des Archivs.
 *
 * @description
 * `StueckPersonenZeile` kommt aus dem Galerie-Paket und holt sich die Instanz
 * beim Gastgeber (`useInstanz`). In der Galerie liefert ihn der Montagepunkt,
 * unter `/library` gibt es keinen: Ohne diese Huelle wirft die Zeile beim
 * Rendern und reisst die ganze Vorschau mit (Befund 27.12.2026, dieselbe
 * Fehlerart wie #248). Im Archiv deshalb nur diese Komponente verwenden;
 * `stueck-personen-ausserhalb-galerie.test.tsx` haelt das fest.
 *
 * @module components/library/file-preview
 */

import type { ComponentProps } from 'react'
import { AppGalleryHost } from '@/components/providers/app-gallery-host'
import { StueckPersonenZeile } from '@ks/module-explorer/react'

export function ArchivStueckPersonen(props: ComponentProps<typeof StueckPersonenZeile>) {
  return (
    <AppGalleryHost>
      <StueckPersonenZeile {...props} />
    </AppGalleryHost>
  )
}
