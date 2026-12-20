/**
 * @fileoverview Root Layout Component - Application Shell
 * 
 * @description
 * The root layout component for the Next.js application. Provides the application shell
 * with authentication (Clerk), theming, storage context, and layout components.
 * Handles build-time rendering without Clerk and runtime rendering with full providers.
 * 
 * @module core
 * 
 * @exports
 * - default: RootLayout component
 * - metadata: Page metadata for SEO
 * 
 * @usedIn
 * - Next.js framework: Automatically wraps all pages
 * - All pages: Inherit layout structure and providers
 * 
 * @dependencies
 * - @/lib/auth/provider: Anmelde-Schicht (Clerk oder lokaler Besitzer, Welle O1)
 * - @ks/shell/providers: Theme- und Query-Provider der Schale
 * - @/contexts/storage-context: Storage context provider
 * - @/components/layouts/app-layout: Main application layout
 * - @/components/layouts/home-layout: Home page layout
 */

import "@/styles/globals.css"
import { GeistSans } from 'geist/font/sans';
import { ThemeProvider, QueryProvider } from "@ks/shell/providers"
// Bewusst die Unterpfade, nicht die Sammel-Einstiege: Das Layout ist eine
// Server-Komponente. Holt sie einen Baustein ueber einen Sammel-Einstieg, nimmt
// der Build ALLE Client-Bausteine dahinter in den ersten Code jeder Seite
// (Analyse docs/analysis/ladezeiten-und-nachladen.md, Welle L1).
import { TooltipProvider } from '@ks/ui/tooltip'
import { Toaster as HookToaster } from '@ks/ui/toaster'
import { Toaster } from "sonner"
// Die App hat ZWEI Meldungssysteme: `sonner` und den shadcn-Hook
// `useToast`. Letzterer wird in 41 Dateien benutzt, seine Anzeige war
// aber nie eingehaengt — jede Meldung daraus (kopiert, gespeichert,
// Fehler) verschwand still (Befund 27.08.2026). Beide bleiben stehen,
// bis eine Zusammenfuehrung ansteht.
import { AuthProvider } from "@/lib/auth/provider"
import { getAuthMode } from "@/lib/auth/mode"
import { StorageContextProvider } from '@/contexts/storage-context'
import { JotaiLocaleProvider, LocaleGate } from '@ks/i18n/react'
import { AppLayout } from "@/components/layouts/app-layout"
import { HomeLayout } from "@/components/layouts/home-layout"
import { getRootLandingTargetForHost } from "@/lib/root-landing"
import { ConditionalFooter } from "@/components/home/conditional-footer"
import { AutoAcceptInvites } from "@/components/auth/auto-accept-invites"
import { ViewerLoggerBridge } from "@/components/providers/viewer-logger-bridge"
import { LibraryChangeBridge } from "@/components/providers/library-change-bridge"
import { ClerkGalleryViewerBridge } from "@/components/providers/clerk-gallery-viewer-bridge"
import { GalleryViewerProvider, ANONYMOUS_VIEWER } from "@ks/module-explorer/viewer"
import { headers, cookies } from 'next/headers'
import { getLocale, type Locale } from '@ks/i18n'
import { NuqsAdapter } from 'nuqs/adapters/next/app'

export const metadata = {
  title: "Knowledge Scout",
  description: "Wissen entdecken und organisieren",
}

// Fehlender oder Platzhalter-Clerk-Key: dann wird ohne Clerk gerendert (wie bisher).
const clerkKeyMissing = !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY === 'dummy_pk_test_placeholder' ||
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY === '';

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  // Ermittele Server-Locale bevorzugt aus Middleware-Header, sonst Cookie/Accept-Language
  const headersList = await headers()
  const cookieStore = await cookies()
  const headerLocale = headersList.get('x-locale') || undefined
  const cookieValue = cookieStore.get('locale')?.value
  const acceptLanguage = headersList.get('accept-language') || undefined
  const serverLocale = (headerLocale as Locale) || getLocale(undefined, cookieValue, acceptLanguage)
  // Anmelde-Modus (KS_AUTH_MODE, Welle O1): fehlt er, wirft getAuthMode() laut.
  // Erst nach headers()/cookies() gelesen: Beim Build bricht Next vorher als
  // dynamische Seite ab, so wie zuvor beim Zugriff auf Clerk.
  const authMode = getAuthMode()

  // Prüfen, ob wir im Build-Prozess sind
  // Während des Builds ist NEXT_RUNTIME="build" oder es gibt (im Modus clerk)
  // keine/dummy Clerk Keys. Der Modus lokal braucht keinen Clerk-Key.
  const isBuildTime = process.env.NEXT_RUNTIME === 'build' ||
    (authMode === 'clerk' && clerkKeyMissing);

  // Während des Builds ein minimales Layout ohne Clerk rendern
  if (isBuildTime) {
    return (
      <html lang={serverLocale} suppressHydrationWarning>
        <body className={GeistSans.className}>
          <ThemeProvider
            attribute="class"
            defaultTheme="light"
            enableSystem
            disableTransitionOnChange
          >
            <JotaiLocaleProvider serverLocale={serverLocale}>
              <LocaleGate>
                <StorageContextProvider>
                  <QueryProvider>
                    <ViewerLoggerBridge />
                    <LibraryChangeBridge />
                    {/* Build-Zeit: kein Clerk verfuegbar, also der anonyme
                        Betrachter. Ohne Provider wuerfe `useGalleryViewer`. */}
                    <GalleryViewerProvider viewer={ANONYMOUS_VIEWER}>
                      <TooltipProvider>
                        <NuqsAdapter>
                          <HomeLayout>
                            {children}
                          </HomeLayout>
                        </NuqsAdapter>
                        <ConditionalFooter />
                        <Toaster richColors />
                        <HookToaster />
                      </TooltipProvider>
                    </GalleryViewerProvider>
                  </QueryProvider>
                </StorageContextProvider>
              </LocaleGate>
            </JotaiLocaleProvider>
          </ThemeProvider>
        </body>
      </html>
    );
  }

  // E7 + Variante B: Slug der Root-Landingpage (oder null) fuer den aktuellen
  // Host. Nur im Runtime-Zweig gelesen, damit der Build-Zweig keinen DB-Zugriff
  // ausloest. AppLayout blendet damit die Shell auf `/` serverseitig aus (kein
  // TopNav-Flash). Host-abhaengig, damit eine gemappte Domain (z.B.
  // oldiesforfuture.org) shell-frei rendert, knowledgescout.org aber unveraendert bleibt.
  const rootLandingHost = headersList.get('x-forwarded-host') ?? headersList.get('host')
  const rootLandingSlug = (await getRootLandingTargetForHost(rootLandingHost))?.slug ?? null

  return (
    <AuthProvider mode={authMode}>
      <html lang={serverLocale} suppressHydrationWarning>
        <body className={GeistSans.className}>
          <ThemeProvider
            attribute="class"
            defaultTheme="light"
            enableSystem
            disableTransitionOnChange
          >
            <JotaiLocaleProvider serverLocale={serverLocale}>
              <LocaleGate>
                <StorageContextProvider>
                  <QueryProvider>
                    <AutoAcceptInvites />
                    <ViewerLoggerBridge />
                    <LibraryChangeBridge />
                    {/* Reicht den angemeldeten Nutzer als Galerie-Betrachter
                        herein. Muss ALLES umschliessen, was `useLibraryRole`
                        nutzt — auch `LibraryVerificationWarning` auf
                        /explore/[slug] und die Filterleiste. */}
                    <ClerkGalleryViewerBridge>
                      <TooltipProvider>
                        {/* overflow-x-clip: Was im Seitenfluss seitlich ueberragt, verbreitert die Seite
                            nicht (Handy-Browser zoomen sonst heraus). Fixierte Dialoge bleiben unberuehrt. */}
                        <div className="relative min-h-screen flex flex-col overflow-x-clip">
                          <NuqsAdapter>
                            <AppLayout rootLandingSlug={rootLandingSlug}>
                              {children}
                            </AppLayout>
                          </NuqsAdapter>
                          {/* Gleiche Host-Entscheidung wie AppLayout: auf der
                              gemappten Domain-Root entfaellt der KS-Footer
                              (die Website rendert ihre eigene Fusszeile). */}
                          <ConditionalFooter rootLandingSlug={rootLandingSlug} />
                        </div>
                        <Toaster richColors />
                        <HookToaster />
                      </TooltipProvider>
                    </ClerkGalleryViewerBridge>
                  </QueryProvider>
                </StorageContextProvider>
              </LocaleGate>
            </JotaiLocaleProvider>
          </ThemeProvider>
        </body>
      </html>
    </AuthProvider>
  )
}