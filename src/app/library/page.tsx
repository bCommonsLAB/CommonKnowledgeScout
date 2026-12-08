'use client';

import React, { Suspense } from "react";
import { Library } from "@/components/library/library";
import { useAuth } from "@/lib/auth/client";
import { useActiveLibrary, useLibraries, useSetActiveLibraryId } from '@ks/shell/react'
import { ArchivGesperrt } from '@/components/library/verbunden/verbundene-library-hinweis'
import { useSearchParams, useRouter } from "next/navigation";
import { useEffect } from "react";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Skeleton,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@ks/ui'
import { ExclamationTriangleIcon } from "@radix-ui/react-icons";
import { useStorage } from "@/contexts/storage-context";
import { Plus, BookOpen } from "lucide-react";

// Separate Client-Komponente für die URL-Parameter-Logik
function LibraryUrlHandler() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const setActiveLibraryId = useSetActiveLibraryId();
  const { refreshAuthStatus } = useStorage();

  useEffect(() => {
    const urlLibraryId = searchParams?.get('activeLibraryId');
    
    // activeLibraryId aus der URL verarbeiten
    if (urlLibraryId) {
      setActiveLibraryId(urlLibraryId);
      // Speichere auch im localStorage für zukünftige Seitenaufrufe
      localStorage.setItem('activeLibraryId', urlLibraryId);
      
      // Auth-Status aktualisieren für die neue Library
      refreshAuthStatus();
      // Entferne nur activeLibraryId aus der URL, folderId beibehalten.
      // Wenn die URL-Manipulation fehlschlaegt (z.B. wegen ungueltiger Suchparameter),
      // bleibt die alte URL aktiv — der Library-State wurde oben schon korrekt gesetzt,
      // also ist das funktional unkritisch. Wir loggen aber, damit es nicht stille
      // Drift wird (siehe .cursor/rules/no-silent-fallbacks.mdc).
      try {
        const params = new URLSearchParams(searchParams ?? undefined);
        params.delete('activeLibraryId');
        router.replace(params.size ? `/library?${params.toString()}` : '/library');
      } catch (error) {
        console.warn('[LibraryPage] URL-Bereinigung fehlgeschlagen:', error instanceof Error ? error.message : error);
      }
    }

    // Optional: Wenn nur folderId vorhanden ist, nichts tun – die Synchronisation erfolgt über navigateToFolder
  }, [searchParams, setActiveLibraryId, router, refreshAuthStatus]);

  return null;
}

export default function LibraryPage() {
  const { isLoaded: isAuthLoaded, isSignedIn } = useAuth();
  const { isLoading, error } = useStorage();
  const libraries = useLibraries();
  const activeLibrary = useActiveLibrary();
  const router = useRouter();

  // Logging für Debugging: Auth-Status und Loading-State
  React.useEffect(() => {
    console.log('[LibraryPage] 🔍 Status-Check:', {
      isAuthLoaded,
      isSignedIn,
      isLoading,
      hasError: !!error,
      librariesCount: libraries.length,
      timestamp: new Date().toISOString()
    });
  }, [isAuthLoaded, isSignedIn, isLoading, error, libraries.length]);

  // Welle H2: Ohne Dateizugriff (verbundene Library) sichtbar gesperrt,
  // statt auf einen Speicherzugang zu warten, den es hier nicht gibt.
  if (isAuthLoaded && activeLibrary?.faehigkeiten?.dateien === false) {
    return <ArchivGesperrt />;
  }

  // Nutze den StorageContext statt eigenes Loading
  if (!isAuthLoaded || isLoading) {
    console.log('[LibraryPage] ⏳ Warte auf Auth oder Storage Loading...', {
      isAuthLoaded,
      isLoading
    });
    return <div className="p-8">
      <Skeleton className="h-[500px] w-full" />
    </div>;
  }

  if (!isSignedIn) {
    console.warn('[LibraryPage] ❌ Benutzer nicht angemeldet - Zugriff verweigert');
    return <div className="p-8">
      <Alert variant="destructive">
        <ExclamationTriangleIcon className="h-4 w-4" />
        <AlertTitle>Fehler</AlertTitle>
        <AlertDescription>
          Sie müssen angemeldet sein, um auf die Bibliothek zugreifen zu können.
        </AlertDescription>
      </Alert>
    </div>;
  }

  if (error) {
    return <div className="p-8">
      <div className="mb-8">
        <Alert variant="destructive">
          <ExclamationTriangleIcon className="h-4 w-4" />
          <AlertTitle>Fehler</AlertTitle>
          <AlertDescription>
            {error}
          </AlertDescription>
        </Alert>
      </div>
    </div>;
  }

  // Zeige eine freundliche Meldung, wenn keine Bibliotheken vorhanden sind
  if (libraries.length === 0) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center p-8">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <div className="flex justify-center mb-4">
              <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center">
                <BookOpen className="w-8 h-8 text-primary" />
              </div>
            </div>
            <CardTitle>Keine Bibliotheken vorhanden</CardTitle>
            <CardDescription>
              Erstellen Sie Ihre erste Bibliothek, um mit der Organisation Ihrer Dokumente zu beginnen.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Button 
              className="w-full" 
              onClick={() => router.push('/settings?newUser=true')}
            >
              <Plus className="w-4 h-4 mr-2" />
              Erste Bibliothek erstellen
            </Button>
            <p className="text-sm text-muted-foreground text-center">
              Sie können lokale Ordner oder Cloud-Speicher wie OneDrive verbinden.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-4rem)] flex-col">
      <Suspense fallback={null}>
        <LibraryUrlHandler />
      </Suspense>
      <div className="flex-1 min-h-0">
        <Library />
      </div>
    </div>
  );
} 