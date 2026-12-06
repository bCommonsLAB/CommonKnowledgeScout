/**
 * @fileoverview Prüf- und Speicherlogik des Einrichtungsfensters (ohne Electron, testbar)
 *
 * Geheime Werte verlassen den Main-Prozess nie: Das Fenster erfährt nur, ob ein
 * Wert gesetzt ist. Leere Felder heißen „bisherigen Wert behalten" — das Fenster
 * sagt das an jedem Feld, das schon einen Wert hat.
 *
 * @see electron/setup-window-main.js
 */
const cfg = require('./desktop-config');

/**
 * @typedef {{ mode: 'missing' | 'edit', configPath: string, userDataDir: string, externalKeys: string[] }} SetupContext
 *   `externalKeys`: Pflichtwerte, die aus der Systemumgebung kommen
 */

/**
 * @param {SetupContext} ctx
 */
function buildSetupState(ctx) {
  const stored = cfg.readUserConfig(ctx.configPath);
  const fields = cfg.REQUIRED_FIELDS.map((f) => {
    const external = ctx.externalKeys.includes(f.key);
    return {
      key: f.key,
      label: f.label,
      hint: f.hint,
      secret: f.secret,
      external,
      hasValue: external || cfg.isSet(stored[f.key]),
      // Aus der Systemumgebung: Dateiwert wäre irreführend, er gilt nicht
      value: !f.secret && !external && cfg.isSet(stored[f.key]) ? stored[f.key] : '',
    };
  });
  return {
    mode: ctx.mode,
    configPath: ctx.configPath,
    userDataDir: ctx.userDataDir,
    missingKeys: fields.filter((f) => !f.hasValue).map((f) => f.key),
    fields,
  };
}

/**
 * Prüft und speichert. Pflichtwerte werden getrimmt; weitere Schlüssel (z. B. aus
 * einer geladenen Datei) bleiben, wie sie sind.
 * @param {SetupContext} ctx
 * @param {Record<string, unknown>} values
 * @returns {{ ok: true, savedKeys: string[] } | { ok: false, errors: Record<string, string> }}
 */
function validateAndSave(ctx, values) {
  /** @type {Record<string, string>} */
  const updates = {};
  for (const [key, raw] of Object.entries(values)) {
    if (typeof raw !== 'string') continue;
    const value = cfg.REQUIRED_KEYS.includes(key) ? raw.trim() : raw;
    if (value !== '') updates[key] = value;
  }

  const errors = cfg.validateValues(updates);
  const stored = cfg.readUserConfig(ctx.configPath);
  for (const field of cfg.REQUIRED_FIELDS) {
    const key = field.key;
    const present = cfg.isSet(updates[key]) || cfg.isSet(stored[key]) || ctx.externalKeys.includes(key);
    if (!present && !errors[key]) errors[key] = `Pflichtfeld. ${field.hint}`;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  try {
    cfg.saveUserConfig(ctx.configPath, updates);
  } catch (err) {
    return { ok: false, errors: { _file: err instanceof Error ? err.message : String(err) } };
  }
  return { ok: true, savedKeys: Object.keys(updates) };
}

module.exports = { buildSetupState, validateAndSave };
