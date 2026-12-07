/**
 * Tests bekommen alle Woerterbuecher sofort, wie der Server (Welle L1, 07.12.2026).
 *
 * Im Browser holt `LocaleGate` nur die aktive Sprache nach; Tests zeichnen
 * Komponenten ohne dieses Gate und erwarten die Texte sofort. Wer das Nachladen
 * selbst prueft, leert den Speicher mit `leereWoerterbuecherFuerTests()`
 * (`tests/unit/i18n/nur-aktive-sprache.test.tsx`).
 */

import { SUPPORTED_LOCALES, getTranslations, registriereWoerterbuch } from '@ks/i18n'

for (const sprache of SUPPORTED_LOCALES) registriereWoerterbuch(sprache, getTranslations(sprache))
