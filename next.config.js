/** @type {import('next').NextConfig} */
const path = require('path'); // eslint-disable-line @typescript-eslint/no-require-imports

/**
 * Welle L7: Wird mit KS_AUTH_MODE=lokal gebaut (Desktop-Installer), kommt die
 * Anmelde-Bibliothek nicht ins Buendel. `@clerk/nextjs` und
 * `@clerk/nextjs/server` zeigen dann auf Ersatzmodule, die laut scheitern
 * (src/lib/auth/ohne-clerk/). Ohne Wert oder mit `clerk` bleibt Clerk drin;
 * so laeuft der Build in beiden Modi. Andere Werte brechen den Build ab.
 * Zur Laufzeit verweigert getAuthMode() den Modus clerk in einem Build ohne
 * Clerk (KS_AUTH_BUENDEL, src/lib/auth/mode.ts).
 */
function anmeldeBuendel(env) {
  const modus = typeof env.KS_AUTH_MODE === 'string' ? env.KS_AUTH_MODE.trim() : '';
  if (modus === 'lokal') return 'ohne-clerk';
  if (modus === '' || modus === 'clerk') return 'mit-clerk';
  throw new Error(`KS_AUTH_MODE="${modus}" ist beim Build unbekannt. Erlaubt: "clerk" oder "lokal".`);
}
const AUTH_BUENDEL = anmeldeBuendel(process.env);
const OHNE_CLERK_ALIAS = {
  '@clerk/nextjs$': path.resolve(__dirname, 'src/lib/auth/ohne-clerk/nextjs.ts'),
  '@clerk/nextjs/server$': path.resolve(__dirname, 'src/lib/auth/ohne-clerk/server.ts'),
};

const nextConfig = {
  output: process.env.IS_PACKAGE_BUILD === 'true' && process.platform !== 'win32' ? 'standalone' : undefined,
  reactStrictMode: process.env.NODE_ENV === 'production',
  // Workspace-Pakete (pnpm-workspace.yaml) werden als Source konsumiert,
  // kein separater Paket-Build-Schritt im Deployment (Migrationsstrategie G1).
  transpilePackages: ['@ks/viewers', '@ks/contracts', '@ks/api-client', '@ks/shell', '@ks/module-explorer', '@ks/module-story', '@ks/module-website', '@ks/ui', '@ks/util', '@ks/i18n'],
  env: {
    BUILD_TARGET: process.env.BUILD_TARGET || 'web',
    IS_PACKAGE_BUILD: process.env.IS_PACKAGE_BUILD || 'false',
    KS_AUTH_BUENDEL: AUTH_BUENDEL,
  },
  // Electron-Modul nicht in den Next.js Server-Bundle aufnehmen (wird zur Laufzeit bereitgestellt)
  // PGlite (ADR 0013) laedt WebAssembly- und Datendateien relativ zu seinem Paket;
  // gebuendelt faende es sie nicht. Erst ab P1 importiert App-Code src/lib/db/postgres.ts.
  serverExternalPackages: ['electron', '@electric-sql/pglite', '@electric-sql/pglite-pgvector'],
  images: {
    // Für Kompatibilität: domains (veraltet, aber manchmal noch benötigt)
    domains: ['www.sfscon.it', 'ragtempproject.blob.core.windows.net'],
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'www.youtube.com' },
      { protocol: 'https', hostname: 'img.youtube.com' },
      { protocol: 'https', hostname: 'i.ytimg.com' },
      { protocol: 'https', hostname: 'www.sfscon.it', pathname: '/**' },
      { protocol: 'https', hostname: 'ragtempproject.blob.core.windows.net', pathname: '/**' },
    ],
  },
  // Kanonisierung: www -> Apex-Domain (permanenter Redirect). Bewusst PRO Domain
  // explizit (kein generisches www.* -> vermeidet ungewollte Effekte auf andere
  // Domains wie www.knowledgescout.org). Weitere Domains einfach als Eintrag ergaenzen.
  // Voraussetzung: die www-Domain bleibt in Dokploy mit gueltigem Zertifikat, damit
  // der Redirect ueber eine bereits sichere TLS-Verbindung erfolgt (keine Cert-Warnung).
  async redirects() {
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'www.oldiesforfuture.org' }],
        destination: 'https://oldiesforfuture.org/:path*',
        permanent: true, // 308 (permanent, von Browsern/SEO wie 301 behandelt)
      },
    ]
  },
  webpack: (config, { isServer }) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      jotai: path.resolve(process.cwd(), 'node_modules/jotai'),
      ...(AUTH_BUENDEL === 'ohne-clerk' ? OHNE_CLERK_ALIAS : {}),
    };
    
    // Node.js-Bordmittel im Browser-Buendel leer lassen statt Ersatz-Pakete
    // einzubinden. Treiber (MongoDB, PostgreSQL, PGlite, Speicher) brauchen hier
    // keine Sonderregel mehr: Sie importieren `server-only`, und der Build
    // scheitert, sobald Browser-Code sie erreicht (Welle L6).
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        net: false,
        tls: false,
        crypto: false,
        stream: false,
        url: false,
        zlib: false,
        http: false,
        https: false,
        assert: false,
        os: false,
        path: false,
        fs: false,
        dns: false,
        child_process: false,
      };
    }
    
    if (process.env.IS_PACKAGE_BUILD === 'true') {
      config.externals = config.externals || [];
      config.externals.push('electron');
      config.optimization = {
        ...config.optimization,
        splitChunks: { chunks: 'all', minSize: 20000, maxSize: 500000 },
      };
    }
    return config;
  },
  logging: { fetches: { fullUrl: false } },
  experimental: { serverActions: { bodySizeLimit: '10mb' } },
  eslint: { ignoreDuringBuilds: process.env.IS_PACKAGE_BUILD === 'true' },
  typescript: { ignoreBuildErrors: process.env.IS_PACKAGE_BUILD === 'true' },
};

module.exports = nextConfig;
