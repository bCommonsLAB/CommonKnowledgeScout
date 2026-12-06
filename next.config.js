/** @type {import('next').NextConfig} */
const path = require('path'); // eslint-disable-line @typescript-eslint/no-require-imports

const nextConfig = {
  output: process.env.IS_PACKAGE_BUILD === 'true' && process.platform !== 'win32' ? 'standalone' : undefined,
  reactStrictMode: process.env.NODE_ENV === 'production',
  // Workspace-Pakete (pnpm-workspace.yaml) werden als Source konsumiert,
  // kein separater Paket-Build-Schritt im Deployment (Migrationsstrategie G1).
  transpilePackages: ['@ks/viewers', '@ks/contracts', '@ks/api-client', '@ks/shell', '@ks/module-explorer', '@ks/module-story', '@ks/module-website', '@ks/ui', '@ks/util', '@ks/i18n'],
  env: {
    BUILD_TARGET: process.env.BUILD_TARGET || 'web',
    IS_PACKAGE_BUILD: process.env.IS_PACKAGE_BUILD || 'false'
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
    };
    
    // MongoDB und Node.js-spezifische Module nur auf dem Server verfügbar machen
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
        'mongodb-client-encryption': false,
      };
      
      // MongoDB-Module explizit externalisieren (werden nicht im Browser-Bundle gebündelt)
      config.externals = config.externals || [];
      config.externals.push({
        'mongodb': 'commonjs mongodb',
        'mongodb-client-encryption': 'commonjs mongodb-client-encryption',
      });

      // SQL-Treiber (ADR 0013, Welle P2) wie MongoDB: LibraryService liest die
      // Libraries ueber src/lib/db/ und liegt per dynamischem Import im
      // Client-Graphen der StorageFactory (storage-factory → onedrive/token-db).
      // Dort laeuft er nie; die Treiber und ihre "node:"-Module bleiben draussen.
      config.externals.push(({ request }, callback) => {
        const nurServer =
          /^node:/.test(request || '') ||
          /^(postgres|@electric-sql\/pglite)(\/|$)/.test(request || '') ||
          /^drizzle-orm\/(pglite|postgres-js)(\/|$)/.test(request || '');
        return nurServer ? callback(null, `commonjs ${request}`) : callback();
      });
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
