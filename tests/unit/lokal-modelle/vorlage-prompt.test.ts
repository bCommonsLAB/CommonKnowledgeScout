/**
 * Nachbildung des Secretary-Prompts (vorlage-prompt.ts). Die Erwartungen
 * stammen aus einem Lauf des echten `template_utils.py` (CommonSecretaryServices)
 * mit denselben Eingaben (05.12.2026) — aendert sich dort der Prompt, muss
 * dieser Test nachgezogen werden.
 */
import { describe, expect, it } from 'vitest'
import { baueTransformationsPrompt, leseVorlagenFelder, schemaAusFeldern, STANDARD_SYSTEMPROMPT_TEXT } from '@/lib/lokal-modelle/vorlage-prompt'

const VORLAGE = [
  '---',
  'title: {{title|Titel des Dokuments, höchstens 80 Zeichen}}',
  'tags: {{tags|Liste von 3 bis 6 Schlagworten}}',
  'fileName: ',
  '---',
  '# {{title|Titel des Dokuments, höchstens 80 Zeichen}}',
  '',
  '{{summary|Zusammenfassung in 3 Sätzen}}',
  'Quelle: {{fileName}}',
  '',
  '--- systemprompt',
  'Du bist ein sorgfältiger Archivar. Antworte in {target_language}.',
].join('\n')

const KONTEXT = { fileName: 'protokoll.pdf', knownNames: ['A. Muster'] }
const TEXT = 'Am 3. März 2025 hat die Gemeinde ein Photovoltaik-Projekt beschlossen.'

describe('baueTransformationsPrompt', () => {
  it('baut System- und Nutzernachricht wie transform_by_template', () => {
    const p = baueTransformationsPrompt({ vorlage: VORLAGE, text: TEXT, sprache: 'de', kontext: KONTEXT })
    expect(p.nachrichten[0].content).toBe(
      'Du bist ein sorgfältiger Archivar. Antworte in de.\n\nIMPORTANT: Your response must be a valid JSON object where each key corresponds to a template variable.',
    )
    expect(p.nachrichten[1].content).toBe(
      'Analyze the following text and extract the information as a JSON object:\n\n' +
        `TEXT:\n${TEXT}\n\n` +
        'CONTEXT:\n{\n  "fileName": "protokoll.pdf",\n  "knownNames": [\n    "A. Muster"\n  ]\n}\n\n' +
        'REQUIRED FIELDS:\n{\n  "title": "Titel des Dokuments, höchstens 80 Zeichen",\n  "tags": "Liste von 3 bis 6 Schlagworten",\n  "summary": "Zusammenfassung in 3 Sätzen"\n}\n\n' +
        'INSTRUCTIONS:\n1. Extract all required information from the text\n2. Return a single JSON object where each key matches a field name\n' +
        '3. Provide all values in language: de\n4. Ensure the response is valid JSON\n5. Do not include any text outside the JSON object',
    )
  })

  it('nimmt reine Frontmatter-Kontextfelder (ohne Beschreibung) nicht in die verlangten Felder', () => {
    const felder = leseVorlagenFelder(VORLAGE)
    expect(felder.get('fileName')).toEqual({ beschreibung: 'YAML Frontmatter Variable', imFrontmatter: true })
    const p = baueTransformationsPrompt({ vorlage: VORLAGE, text: TEXT, sprache: 'de', kontext: KONTEXT })
    expect(Object.keys(p.felder)).toEqual(['title', 'tags', 'summary'])
  })

  it('nutzt ohne systemprompt-Block den Standard-Prompt mit Zielsprache', () => {
    const p = baueTransformationsPrompt({ vorlage: '{{summary|Kurz}}', text: TEXT, sprache: 'it', kontext: {} })
    expect(p.nachrichten[0].content).toBe(STANDARD_SYSTEMPROMPT_TEXT.replace('{target_language}', 'it'))
    expect(p.nachrichten[1].content).toContain('CONTEXT:\n{}\n\n')
  })

  it('wirft bei einer Vorlage ohne Felder statt leer zu transformieren', () => {
    expect(() => baueTransformationsPrompt({ vorlage: '# nur Text', text: TEXT, sprache: 'de', kontext: {} })).toThrow(/ohne Felder/)
  })
})

describe('schemaAusFeldern', () => {
  it('macht jedes Feld zur Pflicht', () => {
    const s = schemaAusFeldern({ a: 'x', b: 'y' })
    expect(s.required).toEqual(['a', 'b'])
    expect(Object.keys(s.properties as object)).toEqual(['a', 'b'])
  })
})
