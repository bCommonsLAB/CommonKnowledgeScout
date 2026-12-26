/**
 * Duenne Re-Export-Fassade (Migrationsstrategie G2): der eigentliche Inhalt
 * lebt seit Welle M2 in `@ks/contracts` (`packages/contracts/src/storage-provider.ts`).
 * Breite Importeure (`@/lib/storage/types`) bleiben so unveraendert lauffaehig;
 * eine Folgewelle kann sie nach und nach auf `@ks/contracts` umstellen.
 */
export type {
  StorageItemMetadata,
  StorageItem,
  StorageValidationResult,
  StorageProvider,
} from '@ks/contracts'
export {
  StorageError,
  SPEICHER_NICHT_VERBUNDEN,
  istAnmeldungNoetig,
} from '@ks/contracts'

// Welle ST1: optimistische Sperre (`storage-versioning.ts`) — ueber dieselbe
// Fassade erreichbar wie der Rest des Vertrags.
export type {
  StorageUpdateOptions,
  StorageUpdateResult,
  StorageVersioning,
} from '@ks/contracts'
export {
  StorageVersionConflictError,
  isVersionConflict,
  supportsVersioning,
} from '@ks/contracts'

// Welle ST4: Selbstauskunft der Provider (`storage-capabilities.ts`).
export type { StorageCapabilityInfo, StorageCapabilities } from '@ks/contracts'
export { supportsCapabilities } from '@ks/contracts'

// Wer den Library-Ordner direkt oeffnen kann (`storage-zugriffe.ts`).
export type {
  StorageZugriffe, ZugriffArt,
  ZugriffeErgebnis, ZugriffeFehler, ZugriffeNichtMoeglich, ZugriffeTeilweise,
  ZugriffEintrag, ZugriffFehlerGrund, ZugriffLuecke, ZugriffOrdner, ZugriffRecht, ZugriffSpeicher,
} from '@ks/contracts'
export { supportsZugriffe } from '@ks/contracts'
