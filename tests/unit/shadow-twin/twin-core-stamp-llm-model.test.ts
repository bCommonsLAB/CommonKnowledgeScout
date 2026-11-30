/**
 * K5-Nachtrag 2.102.0: `llm_model` im Frontmatter einer Transformation — nur,
 * was die Antwort des Secretary nennt; nie geraten, kein Kern-Pflichtfeld.
 */
import { describe, expect, it } from 'vitest'
import { modelFromTemplateResponse } from '@/lib/external-jobs/template-response-model'
import { createMarkdownWithFrontmatter } from '@/lib/markdown/compose'
import { parseFrontmatter } from '@/lib/markdown/frontmatter'
import { TWIN_CORE_FIELDS, TWIN_CURATION_FIELDS, TWIN_REVISION_FIELDS, missingTwinCoreFields } from '@/lib/shadow-twin/twin-core-fields'
import { TWIN_LLM_MODEL_FIELD, stampTwinCoreFrontmatter } from '@/lib/shadow-twin/twin-core-stamp'

const BASIS = { kind: 'transformation' as const, sourceFileName: 'Quelle.pdf', targetLanguage: 'de', templateName: 'bericht', generatedBy: 'knowledgescout/pipeline', generatedAt: '2026-11-30T10:00:00.000Z' }
const MARKDOWN = createMarkdownWithFrontmatter('# Titel\n\nText.', { title: 'Ein "Titel" mit \\ Zeichen', tags: ['a', 'b'] })

describe('stampTwinCoreFrontmatter — llm_model', () => {
  it('schreibt das Modell flach ins Frontmatter, wenn der Lauf es nennt', () => {
    const { meta, body } = parseFrontmatter(stampTwinCoreFrontmatter(MARKDOWN, { ...BASIS, llmModel: ' anbieter/modell-x ' }))
    expect(TWIN_LLM_MODEL_FIELD).toBe('llm_model')
    expect(meta.llm_model).toBe('anbieter/modell-x')
    expect(meta).toMatchObject({ type: 'transformation', template: 'bericht', language: 'de', title: 'Ein "Titel" mit \\ Zeichen', tags: ['a', 'b'] })
    expect(body.trim()).toBe('# Titel\n\nText.')
  })

  it('schreibt nichts, wenn der Lauf kein Modell nennt — und entfernt ein mitgebrachtes aus einem frueheren Lauf', () => {
    expect(parseFrontmatter(stampTwinCoreFrontmatter(MARKDOWN, { ...BASIS, llmModel: null })).meta).not.toHaveProperty('llm_model')
    expect(parseFrontmatter(stampTwinCoreFrontmatter(MARKDOWN, { ...BASIS, llmModel: '  ' })).meta).not.toHaveProperty('llm_model')
    const alt = createMarkdownWithFrontmatter('Text.', { title: 'T', llm_model: 'modell-von-gestern' })
    expect(parseFrontmatter(stampTwinCoreFrontmatter(alt, { ...BASIS, llmModel: null })).meta).not.toHaveProperty('llm_model')
    expect(parseFrontmatter(stampTwinCoreFrontmatter(alt, { ...BASIS, llmModel: 'modell-von-heute' })).meta.llm_model).toBe('modell-von-heute')
  })

  it('laesst das Feld unangetastet, wenn keine Transformation lief (Uebernahme, erneutes Speichern)', () => {
    const alt = createMarkdownWithFrontmatter('Text.', { title: 'T', llm_model: 'modell-von-gestern' })
    expect(parseFrontmatter(stampTwinCoreFrontmatter(alt, BASIS)).meta.llm_model).toBe('modell-von-gestern')
    expect(parseFrontmatter(stampTwinCoreFrontmatter(MARKDOWN, BASIS)).meta).not.toHaveProperty('llm_model')
  })

  it('stempelt am Transkript kein Modell', () => {
    const { meta } = parseFrontmatter(stampTwinCoreFrontmatter('Nur Text.', { ...BASIS, kind: 'transcript', templateName: undefined, llmModel: 'modell-x' }))
    expect(meta).not.toHaveProperty('llm_model')
  })

  it('ist idempotent ueber den zentralen Serializer: zweimal stempeln aendert nichts', () => {
    const einmal = stampTwinCoreFrontmatter(MARKDOWN, { ...BASIS, llmModel: 'anbieter/modell-x' })
    expect(stampTwinCoreFrontmatter(einmal, { ...BASIS, llmModel: 'anbieter/modell-x' })).toBe(einmal)
  })

  it('ist kein Kern- oder Kurationsfeld: aelterer Bestand ohne das Feld gilt nicht als unvollstaendig', () => {
    for (const liste of [TWIN_CORE_FIELDS, TWIN_CURATION_FIELDS, TWIN_REVISION_FIELDS]) expect([...liste]).not.toContain('llm_model')
    const { meta } = parseFrontmatter(stampTwinCoreFrontmatter(MARKDOWN, BASIS))
    expect(missingTwinCoreFields(meta, 'transformation')).toEqual([])
    const mit = parseFrontmatter(stampTwinCoreFrontmatter(MARKDOWN, { ...BASIS, llmModel: 'modell-x' })).meta
    expect(missingTwinCoreFields(mit, 'transformation')).toEqual([])
  })
})

describe('modelFromTemplateResponse', () => {
  const zeile = (ueber: Record<string, unknown>) => ({ purpose: 'template_transform', model: 'modell-x', unit: 'tokens', tokens: 100, cost: 0.01, ...ueber })

  it('nimmt das Modell der Zeile template_transform aus dem Block usage', () => {
    expect(modelFromTemplateResponse({ status: 'success', usage: { requests: [zeile({}), zeile({ purpose: 'embedding', model: 'embed' })] } })).toBe('modell-x')
    // Ohne passenden Zweck: die Token-Zeilen ueberhaupt, wenn sie sich einig sind.
    expect(modelFromTemplateResponse({ usage: { requests: [zeile({ purpose: 'transformer' })] } })).toBe('modell-x')
  })

  it('nennt nichts, wenn die Antwort kein Modell oder mehrere nennt — kein geratener Wert', () => {
    expect(modelFromTemplateResponse(null)).toBeNull()
    expect(modelFromTemplateResponse({ status: 'success', data: {} })).toBeNull()
    expect(modelFromTemplateResponse({ usage: { requests: [] } })).toBeNull()
    expect(modelFromTemplateResponse({ usage: { requests: [zeile({ model: '' })] } })).toBeNull()
    expect(modelFromTemplateResponse({ usage: { requests: [zeile({}), zeile({ model: 'modell-y' })] } })).toBeNull()
    // Ein gescheiterter Aufruf hat das Artefakt nicht erzeugt; OCR-Zeilen sind kein Sprachmodell der Transformation.
    expect(modelFromTemplateResponse({ usage: { requests: [zeile({ failed: true })] } })).toBeNull()
    expect(modelFromTemplateResponse({ usage: { requests: [zeile({ purpose: 'ocr', unit: 'pages', model: 'ocr-modell' })] } })).toBeNull()
    expect(modelFromTemplateResponse({ usage: { requests: [zeile({ failed: true, model: 'modell-y' }), zeile({})] } })).toBe('modell-x')
  })

  it('liest bei aelterem Secretary process.llm_info, wenn der Block usage fehlt', () => {
    expect(modelFromTemplateResponse({ process: { llm_info: { requests: [{ model: 'modell-alt', purpose: 'template_transform', tokens: 5 }] } } })).toBe('modell-alt')
  })
})
