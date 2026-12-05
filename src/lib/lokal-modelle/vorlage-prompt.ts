/**
 * @fileoverview Prompt der Template-Transformation, nachgebildet aus dem Secretary Service.
 *
 * @description
 * Getreue Nachbildung von `src/utils/template_utils.py` (extract_system_prompt,
 * extract_structured_variables, replace_context_variables,
 * get_required_field_descriptions) und der Nutzeranweisung aus
 * `transform_by_template` in CommonSecretaryServices. Test A schickt damit
 * dasselbe an ein lokales Modell, was der Secretary an das Cloud-Modell
 * schickt — der Vergleich misst das Modell, nicht einen anderen Prompt.
 *
 * Bewusste Abweichung: Ollama bekommt zusaetzlich ein JSON-Schema mit den
 * Feldnamen als Antwortformat (`schemaAusFeldern`). Der Secretary nutzt nur
 * den JSON-Modus. Mit `format: 'json'` laesst sich der Secretary-Weg
 * nachstellen.
 */

export const STANDARD_SYSTEMPROMPT_TEXT =
  'You are a precise assistant for text analysis and data extraction. ' +
  'Analyze the text and extract the requested information. ' +
  'Provide all answers in the target language ISO 639-1 code:{target_language}. ' +
  'IMPORTANT: Your response must be a valid JSON object where each key corresponds to a template variable.'

export interface VorlagenFeld {
  beschreibung: string
  imFrontmatter: boolean
}

/** Trennt den Block `--- systemprompt` ab; ohne Block gilt der Standard-Prompt. */
export function trenneSystemprompt(vorlage: string): { vorlage: string; systemprompt: string } {
  const marke = '--- systemprompt'
  const pos = vorlage.indexOf(marke)
  if (pos < 0) return { vorlage, systemprompt: STANDARD_SYSTEMPROMPT_TEXT }
  const systemprompt =
    vorlage.slice(pos + marke.length).trim() +
    '\n\nIMPORTANT: Your response must be a valid JSON object where each key corresponds to a template variable.'
  return { vorlage: vorlage.slice(0, pos).trim(), systemprompt }
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Felder aus Frontmatter-Zeilen und `{{name|beschreibung}}`, in der Reihenfolge des Secretary. */
export function leseVorlagenFelder(vorlage: string): Map<string, VorlagenFeld> {
  const felder = new Map<string, VorlagenFeld>()
  const fm = /^---\n([\s\S]*?)\n---/.exec(vorlage)
  if (fm) {
    for (const rohzeile of fm[1].split('\n')) {
      const zeile = rohzeile.trim()
      if (!zeile || !zeile.includes(':')) continue
      const name = zeile.split(':', 1)[0].trim()
      if (!name || felder.has(name)) continue
      const treffer = new RegExp(`\\{\\{${escapeRegex(name)}\\|([^}]+)\\}\\}`).exec(vorlage)
      felder.set(name, { beschreibung: treffer ? treffer[1].trim() : 'YAML Frontmatter Variable', imFrontmatter: true })
    }
  }
  for (const m of vorlage.matchAll(/\{\{([a-zA-Z][a-zA-Z0-9_]*)\|([^}]+)\}\}/g)) {
    const name = m[1].trim()
    if (felder.has(name)) continue
    felder.set(name, { beschreibung: m[2].trim(), imFrontmatter: false })
  }
  return felder
}

/**
 * Ersetzt `{{text}}` und einfache `{{key}}` aus dem Kontext — nur im Body,
 * nicht im Frontmatter (wie `transform_by_template`, Schritt 3).
 */
export function setzeKontextVariablen(vorlage: string, kontext: Record<string, unknown>, text: string): string {
  const fm = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(vorlage)
  const ersetze = (teil: string): string => {
    let out = text ? teil.replace(/\{\{text\}\}/g, () => text) : teil
    const einfache = new Set([...out.matchAll(/\{\{([a-zA-Z][a-zA-Z0-9_]*?)\}\}/g)].map((m) => m[1]))
    for (const [key, wert] of Object.entries(kontext)) {
      if (wert === undefined || wert === null || !einfache.has(key)) continue
      const s = typeof wert === 'object' ? JSON.stringify(wert) : String(wert)
      out = out.replace(new RegExp(`\\{\\{${escapeRegex(key)}\\}\\}`, 'g'), () => s)
    }
    return out
  }
  return fm ? `---\n${fm[1]}\n---\n${ersetze(fm[2])}` : ersetze(vorlage)
}

/** Felder, die das Modell fuellen soll: ohne reine Frontmatter-Kontextfelder. */
export function verlangteFelder(felder: Map<string, VorlagenFeld>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [name, feld] of felder) {
    if (feld.imFrontmatter && feld.beschreibung === 'YAML Frontmatter Variable') continue
    out[name] = feld.beschreibung
  }
  return out
}

export interface TransformationsPrompt {
  nachrichten: Array<{ role: 'system' | 'user'; content: string }>
  felder: Record<string, string>
}

/** Python `json.dumps(obj, indent=2, ensure_ascii=False)` — gleiche Einrueckung wie der Secretary. */
function pyJson(wert: unknown): string {
  return JSON.stringify(wert, null, 2)
}

/** Baut System- und Nutzernachricht genau wie `transform_by_template`. */
export function baueTransformationsPrompt(args: {
  vorlage: string
  text: string
  sprache: string
  kontext: Record<string, unknown>
}): TransformationsPrompt {
  const getrennt = trenneSystemprompt(args.vorlage)
  const vorlage = setzeKontextVariablen(getrennt.vorlage, args.kontext, args.text)
  const felder = verlangteFelder(leseVorlagenFelder(vorlage))
  if (Object.keys(felder).length === 0) throw new Error('Vorlage ohne Felder ({{name|beschreibung}}) — nichts zu transformieren')
  const systemprompt = getrennt.systemprompt.split('{target_language}').join(args.sprache)
  const nutzer =
    'Analyze the following text and extract the information as a JSON object:\n\n' +
    `TEXT:\n${args.text}\n\n` +
    `CONTEXT:\n${pyJson(args.kontext)}\n\n` +
    `REQUIRED FIELDS:\n${pyJson(felder)}\n\n` +
    'INSTRUCTIONS:\n' +
    '1. Extract all required information from the text\n' +
    '2. Return a single JSON object where each key matches a field name\n' +
    `3. Provide all values in language: ${args.sprache}\n` +
    '4. Ensure the response is valid JSON\n' +
    '5. Do not include any text outside the JSON object'
  return { nachrichten: [{ role: 'system', content: systemprompt }, { role: 'user', content: nutzer }], felder }
}

/**
 * JSON-Schema fuer Ollamas strukturierte Ausgabe: jedes Feld Pflicht, Typ
 * offen (Text, Liste oder Zahl — die Vorlage legt ihn nur in Worten fest).
 */
export function schemaAusFeldern(felder: Record<string, string>): Record<string, unknown> {
  const properties: Record<string, unknown> = {}
  for (const [name, beschreibung] of Object.entries(felder)) {
    properties[name] = { description: beschreibung.slice(0, 300) }
  }
  return { type: 'object', properties, required: Object.keys(felder) }
}
