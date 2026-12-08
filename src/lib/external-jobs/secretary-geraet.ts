/**
 * @fileoverview Secretary-Zugang eines Geraets fuer eine verbundene Library (E10, 08.12.2026).
 *
 * Teil von `resolveLibrarySecretaryConfig` (`secretary-url.ts`), keine eigene
 * Aufloesung: Dort entscheidet sich, welcher Zugang gilt; hier steht nur die
 * Regel fuer eine Library an einer Web-Instanz.
 *
 * Reihenfolge, ausdruecklich und ohne Ausweichen:
 * 1. **Von Hand** auf diesem Geraet eingetragen (eigener Secretary im Buero),
 * 2. **uebernommen** beim Verbinden (Zugang der Library an der Web-Instanz),
 * 3. sonst ein Fehler mit Klartext. Die Verbindungsfelder im Steckbrief der
 *    Library zaehlen nicht: Die Web-Instanz schickt den Schluessel dort
 *    maskiert, und die Umgebung dieses Geraets kennt keinen Secretary der
 *    Web-Instanz.
 *
 * Das Geraet ruft den Secretary direkt (`useDirectConnection`): Eine
 * Rueckruf-Adresse auf diesem Geraet erreicht der Secretary nicht.
 */
import type { LibrarySecretaryServiceConfig, ResolvedLibrarySecretaryConfig } from './secretary-url'

/** Adresse und Schluessel; der Schluessel verlaesst den Server-Teil der App nur zum Secretary. */
export interface SecretaryZugang {
  adresse: string
  schluessel: string
}

/** Was das Geraet fuer eine verbundene Library hat (beides darf fehlen). */
export interface GeraetSecretaryZugaenge {
  hand?: SecretaryZugang
  uebernommen?: SecretaryZugang
}

export type GeraetZugangQuelle = 'geraet-hand' | 'geraet-uebernommen'

/** Fehler: Fuer diese verbundene Library hat das Geraet keinen Zugang. */
export class OhneSecretaryZugangFehler extends Error {}

/** Wendet die Reihenfolge an; wirft ohne Zugang. */
export function geraetZugangAnwenden(
  cfg: LibrarySecretaryServiceConfig | undefined,
  geraet: GeraetSecretaryZugaenge,
): ResolvedLibrarySecretaryConfig {
  const [zugang, source]: [SecretaryZugang | undefined, GeraetZugangQuelle] = geraet.hand
    ? [geraet.hand, 'geraet-hand']
    : [geraet.uebernommen, 'geraet-uebernommen']
  if (!zugang) {
    throw new OhneSecretaryZugangFehler(
      'Für diese verbundene Library hat dieses Gerät keinen Secretary-Zugang. Er kommt beim Verbinden ' +
        'von der Web-Instanz, wenn du dort mitgestaltest und die Library einen eigenen Zugang hat; ' +
        'sonst unter Einstellungen → Verbindung einen eigenen Secretary eintragen.',
    )
  }
  return {
    effective: {
      ...(cfg ?? {}),
      apiUrl: zugang.adresse,
      apiKey: zugang.schluessel,
      useCustomConfig: true,
      useDirectConnection: true,
    },
    override: { overrideBaseUrl: zugang.adresse, overrideApiKey: zugang.schluessel },
    source,
  }
}
