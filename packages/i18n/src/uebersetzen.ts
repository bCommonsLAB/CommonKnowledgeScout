/**
 * Nachschlagen eines Schluessels in einem Woerterbuch — die EINE Regel fuer
 * Server (`core.ts`, alle Sprachen) und Browser (`woerterbuch.ts`, nur die
 * aktive Sprache). Reine Rechnung, kennt keine Woerterbuch-Dateien.
 *
 * Reihenfolge wie bisher: Text der Sprache → deutscher Text (historisches
 * Verhalten) → `defaultValue` des Aufrufers → der Schluessel selbst.
 */

/**
 * Übersetzt einen Schlüssel mit optionalen Parametern
 *
 * @param woerterbuch - Das Wörterbuch der aktuellen Sprache
 * @param deutsch - Das deutsche Wörterbuch (Rückfall für fehlende Schlüssel)
 * @param key - Der Übersetzungsschlüssel (z.B. 'home.hero.title')
 * @param params - Optionale Parameter für Platzhalter (z.B. {name: 'John'})
 */
export function uebersetzeAus(
  woerterbuch: unknown,
  deutsch: unknown,
  key: string,
  params?: Record<string, string | number>
): string {
  const keys = key.split('.')

  // Doc-Translations Refactor:
  // i18next-Style `defaultValue` als Fallback unterstuetzen, damit Komponenten
  // sinnvolle Defaults inline definieren koennen, bevor i18n-Keys in alle 5
  // Bundles eingepflegt werden.
  const defaultValue =
    params && typeof params.defaultValue === 'string'
      ? (params.defaultValue as string)
      : undefined

  const value = getNestedValue(woerterbuch, keys)
  if (typeof value === 'string') {
    return replaceParams(value, params)
  }

  // Fallback 1: deutscher Text (historisches Verhalten)
  const deValue = getNestedValue(deutsch, keys)
  if (deValue && typeof deValue === 'string') {
    return replaceParams(deValue, params)
  }

  // Fallback 2: defaultValue aus dem Aufrufer
  if (defaultValue !== undefined) {
    return replaceParams(defaultValue, params)
  }

  // Letzter Fallback: Schluessel selbst (debug-freundlich)
  return key
}

/**
 * Hilfsfunktion zum Abrufen eines verschachtelten Wertes
 */
function getNestedValue(obj: unknown, keys: string[]): unknown {
  let value: unknown = obj
  for (const k of keys) {
    if (value && typeof value === 'object' && k in value) {
      value = (value as Record<string, unknown>)[k]
    } else {
      return undefined
    }
  }
  return value
}

/**
 * Ersetzt Platzhalter in einem String (z.B. {name} -> 'John')
 */
function replaceParams(
  text: string,
  params?: Record<string, string | number>
): string {
  if (!params) return text

  let result = text
  for (const [key, value] of Object.entries(params)) {
    result = result.replace(new RegExp(`\\{${key}\\}`, 'g'), String(value))
  }
  return result
}
