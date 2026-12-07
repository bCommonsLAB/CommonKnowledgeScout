/**
 * @fileoverview Dritte Umsetzung der Domaene `templates`: ueber die Web-Instanz (Welle H2).
 *
 * Nur Vorlagen der verbundenen Library; eine Abfrage ohne oder mit anderer
 * Library-Grenze ist hier ein Fehler. Anlegen, Aendern, Loeschen gehoeren zur
 * Library-Datei (ADR 0015) und kommen mit den Dateien (Welle H3b).
 */
import 'server-only'
import type { TemplateDocument } from '@/lib/templates/template-types'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import { alsListe, alsObjektOderNull, fernLesen, kommtMitWelle } from '@/lib/verbindung/fern-lesen'
import type { TemplateSpeicher } from './template-speicher'

function gleicheLibrary(ort: WebInstanzOrt, libraryId: string | undefined): void {
  if (libraryId !== undefined && libraryId !== ort.libraryId) {
    throw new Error(`Vorlagen der Library ${libraryId} über den Ort von ${ort.libraryId} gelesen.`)
  }
}

export function webTemplates(ort: WebInstanzOrt): TemplateSpeicher {
  return {
    async liste(filter) {
      gleicheLibrary(ort, filter.libraryId)
      return alsListe<TemplateDocument>(await fernLesen(ort, 'vorlagen.liste', { kind: filter.kind }), 'vorlagen.liste')
    },
    async finde(id, libraryId) {
      gleicheLibrary(ort, libraryId)
      return alsObjektOderNull<TemplateDocument>(await fernLesen(ort, 'vorlagen.finde', { id }), 'vorlagen.finde')
    },
    legeAn: async () => kommtMitWelle('Vorlage anlegen', 'H3b'),
    aendere: async () => kommtMitWelle('Vorlage ändern', 'H3b'),
    loesche: async () => kommtMitWelle('Vorlage löschen', 'H3b'),
  }
}
