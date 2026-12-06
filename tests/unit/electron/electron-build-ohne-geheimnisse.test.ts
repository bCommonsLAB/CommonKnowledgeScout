/**
 * @fileoverview Wächter: Der Desktop-Installer enthält keine Zugangsdaten.
 *
 * Repo und GitHub-Releases sind öffentlich. Der Installer bringt deshalb keine
 * Konfiguration mit; die Einrichtung geschieht beim ersten Start. Diese Tests
 * halten fest, dass Workflow und electron-builder.yml keine .env und keine
 * Server-Geheimnisse ins Paket reichen, und prüfen den Paket-Scanner
 * `scripts/check-electron-bundle-secrets.js`.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const repoRoot = path.resolve(__dirname, '../../..');

interface ScannerModule {
  findSecretPatterns: (text: string) => string[];
  findForeignPublicEnvKeys: (text: string) => string[];
  checkProject: (projectDir: string) => { problems: string[]; scannedFiles: number };
}

const scanner = require('../../../scripts/check-electron-bundle-secrets.js') as ScannerModule;

/** Zusammengesetzt, damit keine echten Schlüssel-Muster im Quelltext stehen. */
const FAKE_CLERK_SECRET = ['sk', 'live', 'Q'.repeat(32)].join('_');
const FAKE_MONGO_URI = 'mongodb+srv://' + 'admin' + ':' + 'hunter2' + '@cluster0.example.invalid/db';

function read(rel: string): string {
  return fs.readFileSync(path.join(repoRoot, rel), 'utf8');
}

/** Einträge einer YAML-Liste `key:` (nur flache Listen mit `- wert`). */
function yamlList(text: string, key: string): string[] {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith(`${key}:`));
  expect(start, `Liste ${key} fehlt`).toBeGreaterThanOrEqual(0);
  const items: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) break;
    const m = line.match(/^\s*-\s*"?([^"#]+?)"?\s*$/);
    if (m) items.push(m[1]);
  }
  return items;
}

describe('electron-builder.yml', () => {
  const builder = read('electron-builder.yml');

  it('packt keine .env', () => {
    expect(yamlList(builder, 'files')).not.toContain('.env');
    expect(yamlList(builder, 'asarUnpack')).not.toContain('.env');
  });

  it('packt jede Datei, die die gepackten Electron-Skripte laden', () => {
    const files = new Set(yamlList(builder, 'files'));
    const missing: string[] = [];
    for (const entry of files) {
      if (!entry.startsWith('electron/') || !entry.endsWith('.js')) continue;
      const src = read(entry);
      const refs = [
        ...Array.from(src.matchAll(/require\('\.\/([\w-]+)'\)/g), (m) => `electron/${m[1]}.js`),
        ...Array.from(src.matchAll(/path\.join\(__dirname, '([\w.-]+)'\)/g), (m) => `electron/${m[1]}`),
      ];
      for (const ref of refs) if (!files.has(ref)) missing.push(`${entry} → ${ref}`);
    }
    expect(missing).toEqual([]);
  });
});

describe('Workflow electron-build', () => {
  const workflow = read('.github/workflows/electron-build.yml');

  it('reicht keine serverseitigen Geheimnisse in Build oder Paket', () => {
    expect(workflow).not.toMatch(/secrets\.CLERK_SECRET_KEY/);
    expect(workflow).not.toMatch(/secrets\.MONGODB_/);
    expect(workflow).not.toMatch(/>>?\s*\.env\b/);
  });

  it('prüft das Paket vor electron-builder', () => {
    const scan = workflow.indexOf('node scripts/check-electron-bundle-secrets.js');
    const pack = workflow.indexOf('electron-builder --config');
    expect(scan).toBeGreaterThan(-1);
    expect(scan).toBeLessThan(pack);
  });
});

describe('scripts/check-electron-bundle-secrets.js', () => {
  let tmp: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-bundle-scan-'));
    fs.mkdirSync(path.join(tmp, 'electron'));
    fs.writeFileSync(path.join(tmp, 'electron', 'public.env'), 'NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in\n');
    fs.mkdirSync(path.join(tmp, '.next', 'server'), { recursive: true });
    fs.writeFileSync(path.join(tmp, '.next', 'server', 'page.js'), 'module.exports = 1;');
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('erkennt Clerk-Secret und MongoDB-Adresse mit Zugangsdaten', () => {
    expect(scanner.findSecretPatterns(`x="${FAKE_CLERK_SECRET}"`)).toEqual(['Clerk Secret Key']);
    expect(scanner.findSecretPatterns(`uri: ${FAKE_MONGO_URI}`)).toEqual(['MongoDB-Adresse mit Zugangsdaten']);
  });

  it('schlägt nicht an bei Präfixen im Bibliothekscode und Platzhaltern', () => {
    expect(scanner.findSecretPatterns("key.startsWith('sk_test_')")).toEqual([]);
    expect(scanner.findSecretPatterns('mongodb+srv://<user>:<password>@cluster/')).toEqual([]);
    expect(scanner.findSecretPatterns('mongodb://localhost:27017/dummy')).toEqual([]);
  });

  it('meldet Schlüssel in public.env, die nicht NEXT_PUBLIC_ sind', () => {
    expect(scanner.findForeignPublicEnvKeys('NEXT_PUBLIC_A=1\nMONGODB_URI=x\n')).toEqual(['MONGODB_URI']);
  });

  it('ist zufrieden mit einem sauberen Paket', () => {
    expect(scanner.checkProject(tmp).problems).toEqual([]);
  });

  it('bricht ab, wenn public.env fehlt', () => {
    fs.rmSync(path.join(tmp, 'electron', 'public.env'));
    expect(scanner.checkProject(tmp).problems.join('\n')).toMatch(/public\.env fehlt/);
  });

  it('findet ein Geheimnis in der Build-Ausgabe, aber nicht im Cache', () => {
    fs.writeFileSync(path.join(tmp, '.next', 'server', 'chunk.js'), `const k="${FAKE_CLERK_SECRET}"`);
    fs.mkdirSync(path.join(tmp, '.next', 'cache'));
    fs.writeFileSync(path.join(tmp, '.next', 'cache', 'x.txt'), FAKE_MONGO_URI);
    const { problems } = scanner.checkProject(tmp);
    expect(problems).toEqual([`${path.join('.next', 'server', 'chunk.js')}: Clerk Secret Key`]);
  });
});
