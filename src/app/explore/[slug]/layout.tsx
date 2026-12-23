import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { LibraryService } from '@/lib/services/library-service'

/**
 * Nicht gelistet (Welle BR8): Die Explore-Seite einer NICHT oeffentlichen
 * Library — etwa die Website eines Wir-Raums, die ueber den Link sichtbar ist —
 * traegt `noindex, nofollow`. Oeffentliche Libraries bleiben unveraendert,
 * ausser sie verlangen ein Besucher-Passwort.
 * Gilt auch fuer Unterseiten (`perspective`, `verbrauch`).
 */
export async function generateMetadata(
  { params }: { params: Promise<{ slug: string }> },
): Promise<Metadata> {
  const { slug } = await params
  try {
    const oeffentlich = await LibraryService.getInstance().getPublicLibraryBySlug(slug)
    const pub = oeffentlich?.config?.publicPublishing
    // Mit Besucher-Passwort gehoert auch die Eingabeseite in keine Suchmaschine.
    if (pub?.isPublic === true && pub.passwordProtected !== true) return {}
  } catch (error) {
    // Ohne Antwort der Datenbank lieber nicht indexieren — laut gemeldet, nicht still.
    console.error('[explore/layout] Oeffentlichkeit nicht pruefbar, setze noindex:', error instanceof Error ? error.message : String(error))
  }
  return { robots: { index: false, follow: false } }
}

export default function ExploreSlugLayout({ children }: { children: ReactNode }) {
  return children
}
