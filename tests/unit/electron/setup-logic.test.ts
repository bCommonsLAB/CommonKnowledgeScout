/**
 * @fileoverview Tests für electron/setup-logic.js (Einrichtungsfenster: Zustand, Prüfen, Speichern)
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

interface SetupContext {
  mode: 'missing' | 'edit';
  configPath: string;
  userDataDir: string;
  externalKeys: string[];
}

interface SetupField {
  key: string;
  secret: boolean;
  external: boolean;
  hasValue: boolean;
  value: string;
}

interface SetupLogicModule {
  buildSetupState: (ctx: SetupContext) => { missingKeys: string[]; fields: SetupField[] };
  validateAndSave: (
    ctx: SetupContext,
    values: Record<string, unknown>
  ) => { ok: true; savedKeys: string[] } | { ok: false; errors: Record<string, string> };
}

const logic = require('../../../electron/setup-logic.js') as SetupLogicModule;
const cfg = require('../../../electron/desktop-config.js') as {
  readUserConfig: (filePath: string) => Record<string, string>;
};

const FAKE_CLERK_SECRET = ['sk', 'test', 'Z9y8X7w6V5u4T3s2R1q0P9o8'].join('_');
const FAKE_MONGO_URI = 'mongodb://' + 'nutzer' + ':' + 'geheim' + '@localhost:27017/';

let tmp: string;
let ctx: SetupContext;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-setup-logic-'));
  ctx = { mode: 'missing', configPath: path.join(tmp, '.env'), userDataDir: tmp, externalKeys: [] };
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

const FULL = {
  CLERK_SECRET_KEY: FAKE_CLERK_SECRET,
  MONGODB_URI: FAKE_MONGO_URI,
  MONGODB_DATABASE_NAME: 'testdb',
  MONGODB_COLLECTION_NAME: 'libraries',
};

describe('setup-logic', () => {
  it('meldet ohne Datei alle Pflichtwerte als fehlend und gibt keine Werte heraus', () => {
    const state = logic.buildSetupState(ctx);
    expect(state.missingKeys).toEqual(Object.keys(FULL));
    expect(state.fields.every((f) => f.value === '' && !f.hasValue)).toBe(true);
  });

  it('speichert vollständige Angaben und gibt danach keine geheimen Werte heraus', () => {
    const result = logic.validateAndSave(ctx, { ...FULL, CLERK_SECRET_KEY: `  ${FAKE_CLERK_SECRET}  ` });
    expect(result.ok).toBe(true);
    expect(cfg.readUserConfig(ctx.configPath)).toEqual(FULL);

    const state = logic.buildSetupState({ ...ctx, mode: 'edit' });
    expect(state.missingKeys).toEqual([]);
    const byKey = Object.fromEntries(state.fields.map((f) => [f.key, f]));
    expect(byKey.CLERK_SECRET_KEY.value).toBe('');
    expect(byKey.MONGODB_URI.value).toBe('');
    expect(byKey.CLERK_SECRET_KEY.hasValue).toBe(true);
    expect(byKey.MONGODB_DATABASE_NAME.value).toBe('testdb');
  });

  it('speichert nichts, wenn Pflichtwerte fehlen oder ungültig sind', () => {
    const result = logic.validateAndSave(ctx, { CLERK_SECRET_KEY: 'falsch', MONGODB_URI: '' });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.CLERK_SECRET_KEY).toMatch(/Ungültig/);
    expect(result.errors.MONGODB_URI).toMatch(/^Pflichtfeld\. Beginnt mit mongodb/);
    expect(fs.existsSync(ctx.configPath)).toBe(false);
  });

  it('behält bei leerem Feld den gespeicherten Wert', () => {
    logic.validateAndSave(ctx, FULL);
    const result = logic.validateAndSave(ctx, { ...FULL, CLERK_SECRET_KEY: '', MONGODB_DATABASE_NAME: 'neu' });
    expect(result.ok).toBe(true);
    expect(cfg.readUserConfig(ctx.configPath)).toEqual({ ...FULL, MONGODB_DATABASE_NAME: 'neu' });
  });

  it('zählt Werte aus der Systemumgebung als vorhanden', () => {
    const external = { ...ctx, externalKeys: ['CLERK_SECRET_KEY'] };
    const { CLERK_SECRET_KEY: _omit, ...rest } = FULL;
    expect(_omit).toBeTruthy();
    const result = logic.validateAndSave(external, rest);
    expect(result.ok).toBe(true);
    expect(cfg.readUserConfig(ctx.configPath).CLERK_SECRET_KEY).toBeUndefined();
  });

  it('übernimmt aus einer geladenen Datei auch weitere Schlüssel', () => {
    const result = logic.validateAndSave(ctx, { ...FULL, SECRETARY_SERVICE_URL: 'http://127.0.0.1:5001/api' });
    expect(result.ok).toBe(true);
    expect(cfg.readUserConfig(ctx.configPath).SECRETARY_SERVICE_URL).toBe('http://127.0.0.1:5001/api');
  });
});
