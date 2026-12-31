/**
 * Adresse, die der QR-Code auf einem Etikett trägt: immer die öffentliche Seite
 * der Library mit genau diesem Eintrag. Bewusst NICHT die gerade offene Adresse —
 * dort hängen Filter, Sortierung oder der interne Pfad `/library/gallery` mit dran.
 */

export interface EtikettZiel {
  origin: string
  /** `publicPublishing.slugName` der Library. */
  librarySlug: string | undefined
  /** Adresse des Eintrags (`?doc=`). */
  docSlug: string | null
}

/** `null`, wenn es keine öffentliche Adresse gibt; dann gibt es auch kein Etikett. */
export function etikettAdresse({ origin, librarySlug, docSlug }: EtikettZiel): string | null {
  if (!origin || !librarySlug || !docSlug) return null
  return `${origin}/explore/${encodeURIComponent(librarySlug)}?doc=${encodeURIComponent(docSlug)}`
}

const NUR_HIER = new Set(['localhost', '127.0.0.1', '[::1]'])

/** Ein Etikett mit dieser Adresse liesse sich auf keinem anderen Gerät öffnen. */
export function nurAufDiesemRechner(adresse: string): boolean {
  return NUR_HIER.has(new URL(adresse).hostname)
}
