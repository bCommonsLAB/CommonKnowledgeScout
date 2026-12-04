/**
 * @fileoverview Tests für electron/desktop-config.js und electron/env-file.js
 * (Konfiguration der Desktop-App ohne eingebaute Geheimnisse)
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { parseEnv } from 'util';
import { createRequire } from 'module';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

type EnvRecord = Record<string, string | undefined>;

interface EnvFileModule {
  serializeEnvLine: (key: string, value: string) => string;
  serializeEnv: (values: Record<string, string>, header?: string[]) => string;
}

interface DesktopConfigModule {
  REQUIRED_KEYS: string[];
  readPublicEnv: (filePath: string) => Record<string, string>;
  readUserConfig: (filePath: string) => Record<string, string>;
  applyEnv: (env: EnvRecord, values: Record<string, string>) => string[];
  findMissingKeys: (env: Record<string, string | undefined>) => string[];
  validateValues: (values: Record<string, string>) => Record<string, string>;
  saveUserConfig: (filePath: string, updates: Record<string, string>) => Record<string, string>;
  loadDesktopConfig: (opts: { appDir: string; userDataDir: string; env: EnvRecord }) => {
    configPath: string;
    missingKeys: string[];
    externalKeys: string[];
  };
}

const envFile = require('../../../electron/env-file.js') as EnvFileModule;
const cfg = require('../../../electron/desktop-config.js') as DesktopConfigModule;

/** Zusammengesetzt, damit keine echten Schlüssel-Muster im Quelltext stehen. */
const FAKE_CLERK_SECRET = ['sk', 'test', 'A1b2C3d4E5f6G7h8I9j0K1l2'].join('_');
const FAKE_MONGO_URI = 'mongodb+srv://' + 'nutzer' + ':' + 'p#ss=w?rd' + '@cluster.example.invalid/?retryWrites=true&w=majority';

const VALID_VALUES: Record<string, string> = {
  CLERK_SECRET_KEY: FAKE_CLERK_SECRET,
  MONGODB_URI: FAKE_MONGO_URI,
  MONGODB_DATABASE_NAME: 'testdb',
  MONGODB_COLLECTION_NAME: 'libraries',
};

let tmp: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-desktop-config-'));
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('env-file: Schreiben, das util.parseEnv unverändert zurückliest', () => {
  const values: Record<string, string> = {
    PLAIN: 'abc',
    MONGO: FAKE_MONGO_URI,
    HASH_AND_SPACES: '  a # b  ',
    SINGLE_QUOTE: "it's",
    MULTILINE: 'zeile1\nzeile2',
    BACKTICK_AND_SINGLE: "a`b'c",
    BACKSLASH_N_LITERAL: 'a\\nb',
  };

  for (const [key, value] of Object.entries(values)) {
    it(`Rundreise: ${key}`, () => {
      const parsed = parseEnv(envFile.serializeEnvLine(key, value));
      expect(parsed[key]).toBe(value);
    });
  }

  it('lehnt Werte ab, die sich nicht sicher speichern lassen', () => {
    expect(() => envFile.serializeEnvLine('X', 'a\rb')).toThrow(/Wagenrücklauf/);
    expect(() => envFile.serializeEnvLine('X', 'a\'b`c"d\ne')).toThrow(/zugleich/);
    expect(() => envFile.serializeEnvLine('1X', 'a')).toThrow(/Ungültiger Schlüssel/);
  });

  it('schreibt Kopfzeilen als Kommentare', () => {
    const text = envFile.serializeEnv({ A: '1' }, ['Hinweis']);
    expect(text).toBe("# Hinweis\nA='1'\n");
    expect(parseEnv(text)).toEqual({ A: '1' });
  });
});

describe('desktop-config: öffentliche Build-Werte', () => {
  it('liest public.env mit nur NEXT_PUBLIC_*', () => {
    const file = path.join(tmp, 'public.env');
    fs.writeFileSync(file, 'NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in\n');
    expect(cfg.readPublicEnv(file)).toEqual({ NEXT_PUBLIC_CLERK_SIGN_IN_URL: '/sign-in' });
  });

  it('wirft, wenn public.env ein Geheimnis enthält', () => {
    const file = path.join(tmp, 'public.env');
    fs.writeFileSync(file, `NEXT_PUBLIC_X=1\nCLERK_SECRET_KEY=${FAKE_CLERK_SECRET}\n`);
    expect(() => cfg.readPublicEnv(file)).toThrow(/CLERK_SECRET_KEY/);
  });

  it('wirft, wenn public.env fehlt', () => {
    expect(() => cfg.readPublicEnv(path.join(tmp, 'gibt-es-nicht.env'))).toThrow(/fehlen/);
  });
});

describe('desktop-config: Laden beim Start', () => {
  function writePublicEnv(): void {
    fs.writeFileSync(path.join(tmp, 'public.env'), 'NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in\n');
  }

  it('meldet alle Pflichtwerte als fehlend, wenn es noch keine Nutzer-Konfiguration gibt', () => {
    writePublicEnv();
    const env: EnvRecord = {};
    const result = cfg.loadDesktopConfig({ appDir: tmp, userDataDir: path.join(tmp, 'user'), env });
    expect(result.missingKeys).toEqual(cfg.REQUIRED_KEYS);
    expect(result.configPath).toBe(path.join(tmp, 'user', '.env'));
    expect(env.NEXT_PUBLIC_CLERK_SIGN_IN_URL).toBe('/sign-in');
  });

  it('übernimmt die gespeicherte Konfiguration', () => {
    writePublicEnv();
    const userDir = path.join(tmp, 'user');
    cfg.saveUserConfig(path.join(userDir, '.env'), VALID_VALUES);
    const env: EnvRecord = {};
    const result = cfg.loadDesktopConfig({ appDir: tmp, userDataDir: userDir, env });
    expect(result.missingKeys).toEqual([]);
    expect(env.MONGODB_URI).toBe(FAKE_MONGO_URI);
  });

  it('lässt Werte aus der Systemumgebung gewinnen und meldet sie als extern', () => {
    writePublicEnv();
    const userDir = path.join(tmp, 'user');
    cfg.saveUserConfig(path.join(userDir, '.env'), { MONGODB_DATABASE_NAME: 'aus-datei' });
    const env: EnvRecord = { MONGODB_DATABASE_NAME: 'aus-system' };
    const result = cfg.loadDesktopConfig({ appDir: tmp, userDataDir: userDir, env });
    expect(env.MONGODB_DATABASE_NAME).toBe('aus-system');
    expect(result.externalKeys).toEqual(['MONGODB_DATABASE_NAME']);
    expect(result.missingKeys).toEqual(['CLERK_SECRET_KEY', 'MONGODB_URI', 'MONGODB_COLLECTION_NAME']);
  });

  it('wertet leere Einträge als fehlend', () => {
    expect(cfg.findMissingKeys({ ...VALID_VALUES, MONGODB_URI: '   ' })).toEqual(['MONGODB_URI']);
  });
});

describe('desktop-config: Prüfen und Speichern', () => {
  it('erkennt Tippfehler an der Form', () => {
    const errors = cfg.validateValues({
      CLERK_SECRET_KEY: 'pk_test_abc',
      MONGODB_URI: 'https://example.invalid',
      MONGODB_DATABASE_NAME: 'mit leerzeichen',
    });
    expect(Object.keys(errors).sort()).toEqual(['CLERK_SECRET_KEY', 'MONGODB_DATABASE_NAME', 'MONGODB_URI']);
    expect(cfg.validateValues(VALID_VALUES)).toEqual({});
  });

  it('behält beim Speichern andere Schlüssel der Datei', () => {
    const file = path.join(tmp, 'user', '.env');
    cfg.saveUserConfig(file, { SECRETARY_SERVICE_URL: 'http://127.0.0.1:5001/api' });
    cfg.saveUserConfig(file, VALID_VALUES);
    expect(cfg.readUserConfig(file)).toEqual({
      SECRETARY_SERVICE_URL: 'http://127.0.0.1:5001/api',
      ...VALID_VALUES,
    });
  });
});
