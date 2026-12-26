/**
 * @fileoverview Next.js Middleware - Authentication, routing, and locale handling
 * 
 * @description
 * This middleware handles authentication, public route access, locale detection,
 * and dynamic route exceptions for the Common Knowledge Scout application.
 * It uses the auth layer (`@/lib/auth`, Clerk or the local owner) and provides
 * locale cookie management.
 * 
 * @module core
 * 
 * @exports
 * - default: Clerk middleware function with authentication and locale handling
 * - config: Next.js middleware configuration with route matcher
 * 
 * @usedIn
 * - Next.js framework: Automatically executed by Next.js for all requests
 * - All API routes: Protected by authentication middleware
 * - All pages: Protected by authentication middleware
 * 
 * @dependencies
 * - @/lib/auth/middleware: Anmelde-Schicht (Clerk-Middleware im Modus clerk, ohne Clerk im Modus lokal)
 * - @/lib/i18n: Locale detection and supported locales
 */

import { verifyMcpAccountKey } from '@/lib/mcp/account-key';
import { embedCorsHeaders } from '@/lib/embed/embed-cors';
import { isAnonymousExternalJobsRoute } from '@/lib/external-jobs/anonymous-routes';
import { isGeraeteRouteOhneSitzung } from '@/lib/geraete/routen-ohne-sitzung';
// Anmelde-Schicht (Welle O1): im Modus clerk Clerks Middleware, im Modus lokal ohne Clerk.
import { clerkMiddleware, createRouteMatcher } from '@/lib/auth/middleware';
import { NextResponse } from 'next/server';
import { getLocale, SUPPORTED_LOCALES, type Locale } from '@ks/i18n';
import { getDomainLibraryMap, resolveForeignExploreRedirect, isLandingRedirectCandidate } from '@ks/shell';

// Startup-Log um zu bestätigen, dass Middleware geladen wird (nur in Development)
if (process.env.NODE_ENV === 'development') {
  console.log(`[MIDDLEWARE] 🚀 Middleware wird geladen - ${new Date().toISOString()}`);
}

// Liste der öffentlichen Routen, die ohne Anmeldung zugänglich sind
// Test-/Legacy-Routen entfernt. Externe Callbacks erfolgen über External-Jobs (siehe dynamische Ausnahme unten).
const isPublicRoute = createRouteMatcher([
  '/',
  '/docs(.*)',
  '/explore(.*)',
  '/api/public(.*)',
  // LLM-Modelle werden auch auf öffentlichen Seiten benötigt (z.B. Story-/Chat-UI).
  // Ohne diese Ausnahme maskiert Clerk die Route für anonyme Nutzer als 404.
  '/api/llm-models(.*)',
  '/api/markdown(.*)',
  '/info(.*)',
  '/sign-in(.*)', // Clerk Sign-In Route
  '/sign-up(.*)', // Clerk Sign-Up Route
  '/invite(.*)', // Invite-Accept Route
  // Gast-Recorder fuer Testimonials (Dialog-Fall, Owner-Entscheidung 12.09.2026):
  // die Seite hinter dem QR-Code. Zugang regelt die Seite selbst ueber den
  // Write-Key des Events (`/api/public/testimonials`, `assertTestimonialWriteAccess`).
  '/public/testimonial(.*)'
]);

// Public routes Log (nur in Development)
if (process.env.NODE_ENV === 'development') {
  console.log(`[MIDDLEWARE] 🔧 Public routes configured:`, [
    '/',
    '/docs(.*)',
    '/explore(.*)',
    '/api/public(.*)',
    '/api/llm-models(.*)',
    '/info(.*)',
    '/public/testimonial(.*)',
  ]);
}

// Im Modus clerk die offizielle Clerk-Middleware; im Modus lokal derselbe Handler ohne Clerk
export default clerkMiddleware(async (auth, req) => {
  // Embed (M5): Den Preflight fuer die oeffentlichen Lese-Routen beantworten,
  // BEVOR die Anmeldung geprueft wird — sonst endet OPTIONS in auth.protect()
  // als 404, und der Browser schickt die eigentliche Anfrage nie ab (Audit 03).
  if (req.method === 'OPTIONS') {
    const preflight = embedCorsHeaders('OPTIONS', req.nextUrl.pathname);
    if (preflight) return new NextResponse(null, { status: 204, headers: preflight });
  }

  // Domain-Kopplung (Variante B): Eine per PUBLIC_DOMAIN_LIBRARY_MAP gemappte
  // Domain (z.B. oldiesforfuture.org) darf NUR ihre eigene Library ausliefern.
  // Fremde /explore/<slug>-Anfragen werden zur Hauptplattform umgeleitet
  // (NEXT_PUBLIC_APP_URL), statt fremde Inhalte unter falscher Domain zu zeigen.
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
  const domainMap = getDomainLibraryMap()
  {
    const redirectTarget = resolveForeignExploreRedirect({
      host,
      pathname: req.nextUrl.pathname,
      search: req.nextUrl.search,
      appUrl: process.env.NEXT_PUBLIC_APP_URL,
      map: domainMap,
    })
    if (redirectTarget) {
      return NextResponse.redirect(new URL(redirectTarget, req.url), 307)
    }
  }

  // Sprachauswahl verarbeiten
  const langParam = req.nextUrl.searchParams.get('lang');
  const cookieLocale = req.cookies.get('locale')?.value;
  const acceptLanguage = req.headers.get('accept-language') || undefined;
  
  // Ermittle aktuelle Sprache
  const locale = getLocale(
    req.nextUrl.searchParams,
    cookieLocale,
    acceptLanguage
  );
  
  // Erstelle Response und injiziere die ermittelte Locale als Request-Header,
  // damit Server Components (z.B. Layout) die Sprache ohne searchParams kennen
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('x-locale', locale);
  const response = NextResponse.next({
    request: {
      headers: requestHeaders
    }
  });
  
  // Setze Cookie für Sprachauswahl (30 Tage Gültigkeit)
  if (langParam && SUPPORTED_LOCALES.includes(langParam as Locale)) {
    // Benutzer hat explizit Sprache über URL-Parameter gewählt
    const expires = new Date();
    expires.setTime(expires.getTime() + 30 * 24 * 60 * 60 * 1000);
    response.cookies.set('locale', langParam, {
      expires,
      path: '/',
      sameSite: 'lax',
    });
  } else if (!cookieLocale) {
    // Setze ermittelte Locale als Cookie wenn noch nicht gesetzt
    // (kann Browser-Sprache sein, wenn unterstützt, sonst DEFAULT_LOCALE)
    const expires = new Date();
    expires.setTime(expires.getTime() + 30 * 24 * 60 * 60 * 1000);
    response.cookies.set('locale', locale, {
      expires,
      path: '/',
      sameSite: 'lax',
    });
  }

  // Harte Ausschlüsse: Statische Assets & Next-Interna niemals durch Middleware schützen.
  // Die Dateiendung zählt nur außerhalb von /api: Dort liegen keine statischen Dateien,
  // öffentliche API-Pfade stehen einzeln in den Ausnahmen unten.
  const path = req.nextUrl.pathname;
  const istApi = path === '/api' || path.startsWith('/api/');
  if (
    path.startsWith('/_next') ||
    path === '/favicon.ico' ||
    path.startsWith('/images/') || // Explizit /images/ Verzeichnis erlauben
    path.startsWith('/media/') || // Explizit /media/ Verzeichnis erlauben (Legacy-Support)
    (!istApi && /\.(?:css|js|map|png|jpg|jpeg|gif|webp|ico|svg|txt|woff|woff2|ttf)$/i.test(path))
  ) {
    return;
  }
  
  // Prüfe Public Routes (statisch) + dynamische Ausnahme für Job-Callbacks
  let isPublic = isPublicRoute(req);

  // Dynamische Ausnahme: GET-Requests zu /api/chat/[libraryId]/* für anonyme Benutzer erlauben
  // Die API-Routen prüfen selbst, ob die Library öffentlich ist
  // `docs/by-fileids` (Owner 10.11.2026): Kartendaten zitierter Dokumente — die Story-Sektion
  // der Startseite, das Belege-Blatt und die Galerie laden sie nach. Ohne diesen Eintrag
  // bekamen anonyme Besucher 404 und sahen keine Karten. Die Route verlangt selbst eine
  // öffentliche Library und blendet Entwürfe aus.
  // `verbrauch` (Befund 29.11.2026): Die Verbrauchsseite ist für Besucher gedacht („Verbrauch ansehen"
  // im Fuß jeder Antwort). Ohne diesen Eintrag bekamen anonyme Besucher 404 und die Seite zeigte einen
  // JSON-Fehler. Die Route verlangt selbst eine öffentliche Library und liefert nur Zahlen, keine
  // Fragetexte, Kennungen oder Personen.
  // `verbrauch/aufbauen` (Welle K7): die Kosten des Aufbauens für dieselbe Seite — gleiche Regel, nur Zahlen
  // je Schritt, keine Modelle, Job- oder Datei-Kennungen.
  // `verbrauch/aufbewahren` (Welle K6): der Anteil dieser Library an den Monatskosten — gleiche Regel, nur
  // Beträge dieser Library, keine Belege, keine Arbeit, nichts von anderen Libraries.
  if (!isPublic) {
    const path = req.nextUrl.pathname;
    const isChatApiPath = /^\/api\/chat\/[^/]+\/(docs|docs\/by-fileids|facets|config|stats|doc-meta|chats|doc-by-slug|speaker-images|popular-questions|teppich|verbrauch|verbrauch\/aufbauen|verbrauch\/aufbewahren)$/.test(path);
    const isChatQueriesPath = /^\/api\/chat\/[^/]+\/queries(\/[^/]+)?$/.test(path);
    // `queries/<id>/prompt` (Befund 01.12.2026): die Prompt-Info der Fragen-Sektion — nur lesen. Ohne
    // diesen Eintrag bekamen anonyme Besucher 404 und das Fenster meldete einen Ladefehler. Die Route
    // prueft selbst, dass das Log der Sitzung gehoert, und gibt keinen gespeicherten Text aus.
    const isChatQueryPromptPath = /^\/api\/chat\/[^/]+\/queries\/[^/]+\/prompt$/.test(path);
    // `prompt-vorschau` (25.12.2026): dieselbe Auskunft VOR der Frage — speichert nichts, ruft kein Modell;
    // POST nur wegen des Fragetexts. Die Route verlangt selbst eine oeffentliche Library.
    const isChatPromptVorschauPath = /^\/api\/chat\/[^/]+\/prompt-vorschau$/.test(path);
    const isChatStreamPath = /^\/api\/chat\/[^/]+\/stream$/.test(path);
    if (
      (req.method === 'GET' && (isChatApiPath || isChatQueriesPath || isChatQueryPromptPath)) || 
      (req.method === 'POST' && (isChatStreamPath || isChatPromptVorschauPath)) ||
      (req.method === 'DELETE' && isChatQueriesPath)
    ) {
      isPublic = true;
    }
  }

  // Dynamische Ausnahme (Welle O2): GET /api/media/* liefert die lokale Medienablage aus.
  // Bilder oeffentlicher Libraries sind wie Azure-Blob-URLs ohne Anmeldung lesbar; die
  // Route prueft selbst (checkMediaAccess) und antwortet im Modus azure mit 404.
  if (!isPublic && (req.method === 'GET' || req.method === 'HEAD') && req.nextUrl.pathname.startsWith('/api/media/')) {
    isPublic = true;
  }

  // Dynamische Ausnahme: GET-Requests zu /api/libraries/[id]/access-check für anonyme Benutzer erlauben
  // Die API-Route prüft selbst, ob der Benutzer Zugriff hat
  if (!isPublic) {
    const path = req.nextUrl.pathname;
    const isAccessCheckPath = /^\/api\/libraries\/[^/]+\/access-check$/.test(path);
    if (req.method === 'GET' && isAccessCheckPath) {
      isPublic = true;
    }
  }

  // Dynamische Ausnahme: Read-only Graph-Datenquellen für anonyme Nutzer
  // öffentlicher Libraries — Ähnlichkeit (doc-neighbors) und berechnete
  // Beziehungen (doc-relations). Beide nutzen POST (fileIds im Body, gegen
  // HTTP-431 bei vielen Knoten), daher GET UND POST erlauben. Die Handler
  // prüfen selbst, ob die Library öffentlich ist. NICHT erfasst:
  // /doc-relations/recompute (owner-only Schreib-Lauf) — der bleibt geschützt.
  if (!isPublic) {
    const path = req.nextUrl.pathname;
    const isNeighborsPath = /^\/api\/chat\/[^/]+\/doc-neighbors$/.test(path);
    const isRelationsReadPath = /^\/api\/library\/[^/]+\/doc-relations$/.test(path);
    if ((req.method === 'GET' || req.method === 'POST') && (isNeighborsPath || isRelationsReadPath)) {
      isPublic = true;
    }
  }

  // Dynamische Ausnahme External Jobs: Positivliste statt „jeder POST unter /api/external/jobs/".
  // Offen bleiben nur Secretary-Callback (POST /:jobId), Worker-Start (POST /:jobId/start) und
  // internal/create — alle drei pruefen selbst. Verwaltungsrouten wie /worker brauchen eine
  // Session (Befund 18.11.2026: anonymer POST {"action":"stop"} hielt sonst den Worker an).
  if (!isPublic) {
    const path = req.nextUrl.pathname;
    if (isAnonymousExternalJobsRoute(req.method, path)) {
      isPublic = true;
    }

    // Speicher-Routen (`/api/storage/**`) haben keine Ausnahme: Sie verlangen eine
    // Sitzung. Server-Code ohne Sitzung nimmt `getServerProvider`.

    // Welle O4: Geraete verbinden. Diese drei Routen pruefen selbst — `info` ist
    // ein offenes Kennzeichen, `einloesen` verlangt Einmal-Code und Pruefwort,
    // `fern` verlangt bei jedem Aufruf einen Geraete-Schluessel (keine Clerk-Sitzung).
    // Welle H6 (E22): `bruecke/abholen` und `bruecke/antwort` ebenso.
    if (isGeraeteRouteOhneSitzung(req.method, path)) {
      isPublic = true;
    }

  }

  // Dynamische Ausnahme (Agent/CI): /api/integration-tests/* nur mit validem Internal Token zulassen.
  // Hintergrund: Clerk maskiert private API-Routen für anonyme Requests als 404.
  // Der Integrationstest-Runner arbeitet absichtlich ohne Browser-Session.
  if (!isPublic) {
    const path = req.nextUrl.pathname;
    const isIntegrationTestsApi = path.startsWith('/api/integration-tests/');
    if (isIntegrationTestsApi) {
      const internalToken = String(req.headers.get('X-Internal-Token') || '').trim();
      const expected = String(process.env.INTERNAL_TEST_TOKEN || '').trim();
      if (expected.length > 0 && internalToken === expected) {
        isPublic = true;
      }
    }
  }

  // Dynamische Ausnahme (MCP-Bruecke, Welle 5): /api/mcp/* nur mit validem
  // Bearer-Key zulassen — Legacy-Env-Key ODER signierter Account-Key
  // (Stufe 2). Die Edge hat keinen Mongo-Zugriff, deshalb prueft sie bei
  // Account-Keys NUR die HMAC-Signatur (Secret = MCP_API_KEY); die Route
  // bleibt die Autoritaet und prueft zusaetzlich Hash (Widerruf) gegen die
  // Datenbank. Ohne validen Key bleibt die Route die Clerk-maskierte 404.
  if (!isPublic) {
    const path = req.nextUrl.pathname;
    if (path.startsWith('/api/mcp/')) {
      const bearer = String(req.headers.get('authorization') || '').trim();
      const expected = String(process.env.MCP_API_KEY || '').trim();
      const token = /^bearer\s+/i.test(bearer) ? bearer.replace(/^bearer\s+/i, '').trim() : '';
      if (expected.length > 0 && token.length > 0) {
        if (token === expected || (await verifyMcpAccountKey(token, expected)) !== null) {
          isPublic = true;
        }
      }
    }
  }

  // console.debug(`[Middleware] isPublicRoute: ${isPublic}`);

  // Embed (M5): Antworten der Lese-Routen fuer fremde Herkuenfte lesbar machen.
  // Ob die Library oeffentlich ist, entscheidet weiter die Route selbst.
  const embedCors = embedCorsHeaders(req.method, path);
  if (embedCors) {
    for (const [name, value] of Object.entries(embedCors)) response.headers.set(name, value);
  }

  if (isPublic) return response;

  // Alt-Link-Auffang auf gekoppelten Domains (z.B. oldiesforfuture.org):
  // Unbekannte/private Seiten-Pfade schicken anonyme Besucher NICHT zum Login
  // (sonst indexiert Google Sign-in-URLs), sondern dauerhaft zur Landingpage.
  // Eingeloggte Nutzer sind nicht betroffen — fuer sie gilt weiter auth.protect().
  if (isLandingRedirectCandidate({ host, pathname: path, method: req.method, map: domainMap })) {
    const { userId } = await auth();
    if (!userId) {
      const redirect = NextResponse.redirect(new URL('/', req.url), 301);
      // Browser cachen 301 aggressiv — no-store verhindert, dass ein spaeter
      // eingeloggter Nutzer auf einem App-Pfad im gecachten Redirect haengt.
      redirect.headers.set('Cache-Control', 'no-store');
      return redirect;
    }
  }

  try {
    await auth();
    await auth.protect();
    
  } catch (error) {
    // Nur bei echten Auth-Fehlern loggen, nicht bei 404 (normales Verhalten für anonyme Nutzer)
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    if (errorMessage !== 'NEXT_HTTP_ERROR_FALLBACK;404') {
      console.error(`[MIDDLEWARE] Auth failed for ${req.nextUrl.pathname}`, {
        name: error instanceof Error ? error.name : 'Unknown',
        message: errorMessage
      })
    }
    throw error;
  }
  
  return response;
});

export const config = {
  matcher: [
    // Empfohlenes Muster: schließt _next, /images, /media und alle Pfade mit Dateiendungen aus
    '/((?!.+\\.[\\w]+$|_next|images|media).*)',
    '/',
    '/(api|trpc)(.*)'
  ],
}; 