/**
 * @fileoverview Versand-Entscheid der Abschluss-Mail von `sitzung_eintragen` (Owner 06.12.2026).
 *
 * @description
 * Empfaenger ist der Owner der Library — kein Ersatz-Empfaenger: fehlt er,
 * steht `fehler` mit Grund im Ergebnis. `einmal` (Vorgabe) schickt je Sitzung
 * und Belegsatz nur eine Mail; der Schluessel steht im `mail_log`, damit ein
 * wiederholter, idempotenter Aufruf keine zweite Mail ausloest. Der Eintrag in
 * Block und Chronik ist zu diesem Zeitpunkt schon geschrieben — deshalb wirft
 * dieser Schritt nicht, sondern meldet jeden Fehler im Status.
 *
 * @module agent-view/sitzungen-register/eintragen
 */

import type { TransformationZeile } from '@/lib/repositories/shadow-twin-transformationen'
import { baueAbschlussMail, type AbschlussMail } from './abschluss-mail'
import type { EintragErgebnis, MailMeldung, MailModus } from './eintragen-typen'

export const ABSCHLUSS_MAIL_ART = 'sitzung-abgeschlossen'

export interface MeldeAnschluesse {
  modus: MailModus
  folgeaufgaben: string | null
  /** Mail-Adresse des Owners der Library; null = keine hinterlegt. */
  owner: () => Promise<string | null>
  /** Ging fuer diesen Schluessel schon eine Mail erfolgreich raus? */
  schonGesendet: (schluessel: string) => Promise<boolean>
  /** true = vom Mail-Dienst angenommen (protokolliert im mail_log). */
  senden: (mail: AbschlussMail, an: string, kontext: Record<string, unknown>) => Promise<boolean>
}

/** Sitzung plus sortierte Belege — eine neue Teil-Datei ergibt einen neuen Schluessel. */
export function mailSchluessel(sitzungId: string, zeilen: readonly TransformationZeile[]): string {
  return [sitzungId, ...zeilen.map((z) => z.sourceId).sort()].join('|')
}

export async function meldeAbschluss(
  args: { ergebnis: Omit<EintragErgebnis, 'mail'>; zeilen: readonly TransformationZeile[] },
  a: MeldeAnschluesse,
): Promise<MailMeldung> {
  if (a.modus === 'aus') return { status: 'abgeschaltet', an: null, betreff: null }
  if (args.ergebnis.belege.length === 0 || args.zeilen.length === 0) {
    return { status: 'uebersprungen', an: null, betreff: null, grund: 'kein Beleg eingetragen — keine Mail' }
  }
  let an: string | null = null
  let betreff: string | null = null
  try {
    an = await a.owner()
    if (an === null) return { status: 'fehler', an: null, betreff: null, grund: 'Library ohne Owner-Adresse — keine Mail verschickt' }
    const mail = baueAbschlussMail({ ergebnis: args.ergebnis, zeilen: args.zeilen, folgeaufgaben: a.folgeaufgaben })
    betreff = mail.betreff
    const schluessel = mailSchluessel(args.ergebnis.sitzungId, args.zeilen)
    if (a.modus === 'einmal' && (await a.schonGesendet(schluessel))) return { status: 'schon_gesendet', an, betreff }
    const ok = await a.senden(mail, an, { sitzungId: args.ergebnis.sitzungId, mailSchluessel: schluessel })
    if (!ok) return { status: 'fehler', an, betreff, grund: 'Mail-Dienst hat abgelehnt — Grund im mail_log; mail: "erneut" schickt sie noch einmal' }
    return { status: 'gesendet', an, betreff }
  } catch (error) {
    const grund = error instanceof Error ? error.message : String(error)
    console.error('[sitzung_eintragen] Abschluss-Mail fehlgeschlagen:', error)
    return { status: 'fehler', an, betreff, grund }
  }
}
