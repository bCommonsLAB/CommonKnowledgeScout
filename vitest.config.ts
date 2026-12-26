import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  // Wichtig: TSX/JSX in Tests soll den "automatic" Runtime nutzen,
  // damit Komponenten kein `import React from "react"` benötigen.
  esbuild: {
    jsx: 'automatic',
  },
  resolve: {
    alias: {
      // Nur fuer Tests: Zugriff auf Galerie-Interna im Paket. App-Code darf
      // diesen Pfad nicht nutzen (galerie-schnitt.test.ts prueft das).
      '@ks/module-explorer/gallery': fileURLToPath(new URL('./packages/module-explorer/src/gallery', import.meta.url)),
      // `server-only` (Welle O4): Next loest es beim Bauen selbst auf; im Test
      // gilt dieselbe leere Server-Fassung wie im Server-Buendel von Next.
      'server-only': fileURLToPath(new URL('./node_modules/next/dist/compiled/server-only/empty.js', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  test: {
    environment: 'node',
    // Alle Woerterbuecher sofort, wie auf dem Server: im Browser laedt die
    // Anwendung nur die aktive Sprache nach (Welle L1, `packages/i18n/src/woerterbuch.ts`).
    setupFiles: ['./tests/setup/woerterbuecher.ts'],
    include: ['tests/unit/**/*.test.ts', 'tests/unit/**/*.test.tsx'],
    // Vitest-Default ist 5000ms. Heavy-Import-Char-Tests (z.B.
    // chat-panel-facade, story-topics-contract) laden grosse
    // Modulbaeume kalt und liegen nahe oder ueber dem Default.
    // 15000ms ist konservativ genug, um Cold-Module-Loads auf
    // Windows unter paralleler Test-Last zu ueberstehen, ohne
    // echte Performance-Regressions zu verstecken (>15s ist auch
    // dann noch ein klares Smell).
    testTimeout: 15000,
    // Anmelde-Modus wie auf dem Server (Welle O1): ohne KS_AUTH_MODE wirft die
    // Anmelde-Schicht laut. Tests fuer den Modus selbst setzen ihn mit vi.stubEnv.
    // Medienablage wie auf dem Server (Welle O2): azure. Tests fuer den Modus und
    // die lokale Ablage setzen KS_MEDIA_MODE/KS_MEDIA_DIR mit vi.stubEnv.
    // Datenhaltung wie auf dem Server (Welle P1): mongodb. Die Contract-Tests der
    // Repos setzen KS_DB_MODE=postgres mit vi.stubEnv (tests/unit/repositories/vertrag-treiber.ts).
    // Nie eine echte Datenbank: Steht MONGODB_URI in der Umgebung, koennte ein Test ohne
    // Attrappe dort schreiben (Protokoll, Welle Z1). Leer scheitert er sofort und laut.
    env: { MONGODB_URI: '', KS_AUTH_MODE: 'clerk', KS_MEDIA_MODE: 'azure', KS_DB_MODE: 'mongodb' },
  },
})


