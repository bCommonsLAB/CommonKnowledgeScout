/**
 * Was der Explorer ueber einen Wir-Raum erfaehrt, dessen Website ueber den
 * Link sichtbar ist (Welle BR8) — Antwort von `GET /api/public/libraries/[slug]`
 * fuer Fremde.
 *
 * Bewusst knapp: nur, was die Seiten zum Anzeigen brauchen (Name, Logo,
 * Design-Profil, Galerie-Texte fuer Menue-Beschriftungen). KEINE Chat-Konfig,
 * kein Mitreden-Band, keine Sterne, kein Teppich: Fragen an den Bestand und
 * Galerie bleiben den Teilnehmenden. `nurWebsite: true` sagt dem Explorer,
 * dass er nur die Website zeigt.
 */

import type { Library } from '@/types/library'
import { localizePublicTexts } from '@/lib/public-texts/localize-library-texts'

export interface LinkSichtLibrary {
  id: string
  label: string
  slugName: string
  description?: string
  icon?: string
  requiresAuth: false
  isPublic: false
  siteEnabled: true
  nurWebsite: true
  logoUrl?: string
  gallery?: unknown
  siteTheme?: unknown
  starCountsPublic: false
  carpetEnabled: false
}

export function linkSichtLibrary(library: Library, slug: string, locale: string): LinkSichtLibrary {
  const pub = library.config?.publicPublishing
  // ADR 0014: Besucher-Texte in der Fassung der Oberflaechensprache (Owner-Pruefpunkt BR8)
  const texte = localizePublicTexts(pub, locale)
  return {
    id: library.id,
    label: texte?.publicName || library.label,
    slugName: pub?.slugName || slug,
    description: texte?.description,
    icon: pub?.icon,
    requiresAuth: false,
    isPublic: false,
    siteEnabled: true,
    nurWebsite: true,
    logoUrl: pub?.logoUrl,
    gallery: texte?.gallery,
    siteTheme: pub?.siteTheme,
    starCountsPublic: false,
    carpetEnabled: false,
  }
}
