/**
 * @fileoverview Dritte Umsetzung der Domaene `templates`: ueber die Web-Instanz (Welle H2).
 *
 * Nur Vorlagen der verbundenen Library; eine Abfrage ohne oder mit anderer
 * Library-Grenze ist hier ein Fehler.
 *
 * Welle H3b: Anlegen, Aendern, Loeschen schreiben den Eintrag an der
 * Web-Instanz (Recht Mitgestalten). Die Datei unter `templates/` hat der
 * Schreibweg (`template-schreibweg.ts`) vorher in den Ordner dieses Rechners
 * geschrieben. Kennung, Library und Person setzt die Web-Instanz; was das
 * Geraet davon mitschickt, wird nicht verwendet.
 */
import 'server-only'
import type { TemplateDocument } from '@/lib/templates/template-types'
import type { WebInstanzOrt } from '@/lib/db/umsetzung'
import { alsErledigt, alsListe, alsObjektOderNull, fernLesen, fernSchreiben } from '@/lib/verbindung/fern-lesen'
import type { TemplateSpeicher } from './template-speicher'

function gleicheLibrary(ort: WebInstanzOrt, libraryId: string | undefined): void {
  if (libraryId !== undefined && libraryId !== ort.libraryId) {
    throw new Error(`Vorlagen der Library ${libraryId} über den Ort von ${ort.libraryId} gelesen.`)
  }
}

/** Felder, die die Web-Instanz annimmt; `undefined` faellt weg (Leeren geht ueber `leeren`). */
const INHALT = ['name', 'kind', 'metadata', 'systemprompt', 'markdownBody', 'creation'] as const
const LEERBAR = ['kind', 'creation'] as const

function inhaltDer(doc: Partial<TemplateDocument>): Record<string, unknown> {
  const aus: Record<string, unknown> = {}
  for (const feld of INHALT) if (doc[feld] !== undefined) aus[feld] = doc[feld]
  return aus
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
    async legeAn(doc) {
      gleicheLibrary(ort, doc.libraryId)
      alsErledigt(await fernSchreiben(ort, 'vorlagen.legeAn', { vorlage: inhaltDer(doc) }), 'vorlagen.legeAn')
    },
    async aendere(id, libraryId, aenderung) {
      gleicheLibrary(ort, libraryId)
      const { updatedAt, ...rest } = aenderung
      const leeren = LEERBAR.filter((f) => f in rest && rest[f] === undefined)
      const antwort = await fernSchreiben(ort, 'vorlagen.aendere', { id, aenderung: inhaltDer(rest), leeren, updatedAt })
      alsErledigt(antwort, 'vorlagen.aendere')
      return alsObjektOderNull<TemplateDocument>((antwort as { vorlage?: unknown }).vorlage ?? null, 'vorlagen.aendere')
    },
    async loesche(id, libraryId) {
      gleicheLibrary(ort, libraryId)
      const antwort = await fernSchreiben(ort, 'vorlagen.loesche', { id })
      alsErledigt(antwort, 'vorlagen.loesche')
      return (antwort as { geloescht?: unknown }).geloescht === true
    },
  }
}
