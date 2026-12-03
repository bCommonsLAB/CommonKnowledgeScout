/**
 * Speicher-Entscheidung Vorlage ↔ Inhaltstyp (Owner 02.12.2026): Eine schon
 * gespeicherte Unstimmigkeit sperrt das Speichern der uebrigen Felder nicht.
 */

import { describe, it, expect } from 'vitest'
import { checkTemplateConsistency } from '@/lib/templates/template-consistency'
import {
  CONTENT_TYPE_SETTINGS_HREF,
  decideTemplateSave,
  isTemplateChanged,
} from '@/lib/templates/template-save-decision'

// Nachbild des Befunds: Vorlage erzeugt „book", Library steht auf „climateAction"
const knownTemplates = [
  { name: 'standard-meeting', detailViewType: 'book', fieldKeys: ['title', 'language', 'targetLanguage', 'summary'] },
]
const mismatch = checkTemplateConsistency({
  templateName: 'standard-meeting',
  viewType: 'climateAction',
  knownTemplates,
})

describe('decideTemplateSave', () => {
  it('Vorlage unverändert + unstimmig → speichern mit Warnung „bestand schon vorher"', () => {
    const d = decideTemplateSave({ consistency: mismatch, templateChanged: false })
    expect(d.action).toBe('save-with-warning')
    expect(d.message).toContain('bestand schon vorher')
    expect(d.message).toContain('Ihre übrigen Änderungen werden gespeichert')
    expect(d.showContentTypeLink).toBe(true)
  })

  it('Vorlage geändert + unstimmig → sperren, ohne „bestand schon vorher"', () => {
    const d = decideTemplateSave({ consistency: mismatch, templateChanged: true })
    expect(d.action).toBe('block')
    expect(d.message).not.toContain('bestand schon vorher')
    expect(d.showContentTypeLink).toBe(true)
  })

  it('konsistent → speichern ohne Meldung', () => {
    const ok = checkTemplateConsistency({ templateName: '', viewType: 'climateAction', knownTemplates })
    expect(decideTemplateSave({ consistency: ok, templateChanged: true })).toEqual({
      action: 'save', title: '', message: '', showContentTypeLink: false,
    })
  })

  it('Hinweis (warn) → speichern mit Hinweis, auch wenn geändert', () => {
    const warn = checkTemplateConsistency({ templateName: 'gibt-es-nicht', viewType: 'book', knownTemplates })
    const d = decideTemplateSave({ consistency: warn, templateChanged: true })
    expect(d.action).toBe('save-with-warning')
    expect(d.showContentTypeLink).toBe(false)
  })

  it('Meldung nennt Feld, Anzeigenamen und beide Auswege', () => {
    const d = decideTemplateSave({ consistency: mismatch, templateChanged: false })
    expect(d.message).toContain('Feld „Vorlage“')
    expect(d.message).toContain('„Klima-Maßnahmen“')
    expect(d.message).toContain('„Bücher & Dokumente“')
    expect(d.message).not.toContain('climateAction')
    expect(d.message).toContain('„Automatisch“')
    expect(d.message).toContain('Einstellungen → Archive')
  })

  it('Link zeigt auf den Abschnitt Inhaltstyp der Archiv-Einstellungen', () => {
    expect(CONTENT_TYPE_SETTINGS_HREF).toBe('/settings/archive#inhaltstyp')
  })
})

describe('isTemplateChanged', () => {
  it('vergleicht getrimmt; leer und undefined gelten als gleich', () => {
    expect(isTemplateChanged('standard-meeting', ' standard-meeting ')).toBe(false)
    expect(isTemplateChanged(undefined, '')).toBe(false)
    expect(isTemplateChanged('standard-meeting', '')).toBe(true)
    expect(isTemplateChanged('', 'standard-book')).toBe(true)
  })
})
