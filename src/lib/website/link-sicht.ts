/**
 * Website eines Wir-Raums ueber den Link (Welle BR8, Owner-Entscheid 21.12.2026).
 *
 * Wer die Adresse `/explore/<slug>` einer NICHT oeffentlichen Library kennt,
 * sieht die Seiten ihrer Website (`detailViewType: website`) auch ohne Konto —
 * nicht gelistet, `noindex`. Galerie, Dokumente, Detailansichten und Fragen an
 * den Bestand bleiben den Teilnehmenden vorbehalten.
 *
 * Reine Funktionen: dieselbe Regel fuer Routen, Explorer und Bruecke.
 */

/** Was die Regel aus `publicPublishing` liest. */
export interface LinkSichtEinstellungen {
  isPublic?: boolean
  siteEnabled?: boolean
  siteLinkVisible?: boolean
  passwordProtected?: boolean
}

/**
 * Wie der Schalter wirkt:
 * - `wirksam`: nicht oeffentlich, Website an, Schalter an — Seiten ueber den Link sichtbar.
 * - `aus`: Schalter aus (Vorgabe) — Fremde sehen nichts.
 * - `oeffentlich`: die Library ist oeffentlich; der Schalter ist ohne Bedeutung.
 * - `ohne_website`: Schalter an, aber „Website am Slug anzeigen" (`siteEnabled`) aus — wirkungslos.
 * - `mit_passwort`: Schalter an, aber die Library hat ein Besucher-Passwort — der Link umgeht es nicht.
 */
export type LinkSichtWirkung = 'wirksam' | 'aus' | 'oeffentlich' | 'ohne_website' | 'mit_passwort'

export function linkSichtWirkung(pub: LinkSichtEinstellungen | undefined): LinkSichtWirkung {
  if (pub?.isPublic === true) return 'oeffentlich'
  if (pub?.siteLinkVisible !== true) return 'aus'
  if (pub.passwordProtected === true) return 'mit_passwort'
  if (pub.siteEnabled !== true) return 'ohne_website'
  return 'wirksam'
}

/** Sind die Website-Seiten dieser Library ueber den Link fuer Fremde sichtbar? */
export function websiteUeberLinkSichtbar(pub: LinkSichtEinstellungen | undefined): boolean {
  return linkSichtWirkung(pub) === 'wirksam'
}

/**
 * Koennen Fremde diese Website ueberhaupt lesen? Ueber den Link oder als
 * oeffentliche Library mit Website — nicht hinter Passwort oder Anmeldepflicht.
 */
export function websiteFuerFremdeOffen(pub: (LinkSichtEinstellungen & { slugName?: string; requiresAuth?: boolean }) | undefined): boolean {
  if (!pub?.slugName?.trim() || pub.siteEnabled !== true) return false
  if (pub.isPublic === true) return pub.requiresAuth !== true && pub.passwordProtected !== true
  return websiteUeberLinkSichtbar(pub)
}

/** Der einzige Dokumenttyp, den die Link-Sicht ausliefert. */
export const LINK_SICHT_TYP = 'website'

/** Ist ein Dokument (docMetaJson) eine Website-Seite? Nur die gehen ueber den Link hinaus. */
export function istWebsiteSeite(docMetaJson: Record<string, unknown> | undefined): boolean {
  return docMetaJson?.detailViewType === LINK_SICHT_TYP
}

/** Antworttext, wenn ueber den Link etwas anderes als Website-Seiten verlangt wird. */
export const LINK_SICHT_NUR_SEITEN = 'Über den Link sind nur die Seiten der Website sichtbar'

/** Klartext fuer Bruecke und Formular. */
export function linkSichtText(wirkung: LinkSichtWirkung): string {
  switch (wirkung) {
    case 'wirksam':
      return 'Wer den Link kennt, sieht die Seiten der Website, auch ohne Konto (nicht gelistet, noindex). Anstelle von Fragen, Themen, Dokumentenliste und Abschnitten mit sichtbar=teilnehmende steht für sie ein Türschild mit „Zugang anfragen“.'
    case 'aus':
      return 'Die Website ist nur für Teilnehmende sichtbar.'
    case 'oeffentlich':
      return 'Die Library ist öffentlich; der Schalter hat keine Wirkung.'
    case 'ohne_website':
      return 'Wirkungslos: „Website am Slug anzeigen" (siteEnabled) ist aus.'
    case 'mit_passwort':
      return 'Wirkungslos: Der Passwortschutz ist an; der Link umgeht ihn nicht.'
    default: {
      const unbekannt: never = wirkung
      throw new Error(`Unbekannte Link-Sicht: ${String(unbekannt)}`)
    }
  }
}
