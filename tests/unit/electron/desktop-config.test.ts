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
  readPublicEnv: (filePath: string) => Record<string, string>;
  applyEnv: (env: EnvRecord, values: Record<string, string>) => string[];
}

const envFile = require('../../../electron/env-file.js') as EnvFileModule;
const cfg = require('../../../electron/desktop-config.js') as DesktopConfigModule;

/** Zusammengesetzt, damit keine echten Schlüssel-Muster im Quelltext stehen. */
const FAKE_CLERK_SECRET = ['sk', 'test', 'A1b2C3d4E5f6G7h8I9j0K1l2'].join('_');
const FAKE_MONGO_URI = 'mongodb+srv://' + 'nutzer' + ':' + 'p#ss=w?rd' + '@cluster.example.invalid/?retryWrites=true&w=majority';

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

describe('desktop-config: Werte übernehmen', () => {
  it('lässt Werte aus der Systemumgebung gewinnen', () => {
    const env: EnvRecord = { NEXT_PUBLIC_A: 'aus-system' };
    expect(cfg.applyEnv(env, { NEXT_PUBLIC_A: 'aus-datei', NEXT_PUBLIC_B: 'neu' })).toEqual(['NEXT_PUBLIC_B']);
    expect(env).toEqual({ NEXT_PUBLIC_A: 'aus-system', NEXT_PUBLIC_B: 'neu' });
  });
});
