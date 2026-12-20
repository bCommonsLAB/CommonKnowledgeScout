/**
 * @fileoverview Dimension des vorhandenen Vektor-Suchindex gegen die Library pruefen.
 *
 * @description
 * Befund 20.12.2026 (Abnahme Q1, Library CPR): Der Atlas-Suchindex war mit
 * 2048 Dimensionen angelegt, die Library-Konfiguration sagte 1024. Die
 * Pruefung `checkIndexExists` verglich nur den NAMEN des Index — er galt als
 * vorhanden, die Ingests schrieben 1024er-Vektoren, und erst die erste Frage
 * scheiterte an Atlas („indexed with 2048 dimensions but queried with 1024").
 *
 * Diese Datei liest die Dimension aus der Index-Definition, wie
 * `listSearchIndexes` sie liefert (`latestDefinition`, sonst `definition`),
 * in beiden Formen:
 * - Atlas Search: `mappings.fields.embedding = { type: 'knnVector', dimensions }`
 *   (so legt `buildVectorSearchIndexDefinition` den Index an),
 * - Atlas Vector Search: `fields: [{ type: 'vector', path: 'embedding', numDimensions }]`.
 *
 * Bei Abweichung: Fehler mit beiden Werten und dem Weg hinaus. Der Index wird
 * NICHT still neu gebaut — danach muessten alle Dokumente neu eingebettet
 * werden, und das bleibt eine bewusste Entscheidung.
 *
 * Reine Funktionen, keine Datenbank.
 *
 * @module repositories
 */

/** Pfad des Vektorfelds in den Index-Dokumenten. */
const VEKTOR_FELD = 'embedding'

function alsObjekt(wert: unknown): Record<string, unknown> | null {
  return wert !== null && typeof wert === 'object' && !Array.isArray(wert) ? (wert as Record<string, unknown>) : null
}

function positiveZahl(wert: unknown): number | null {
  return typeof wert === 'number' && Number.isInteger(wert) && wert > 0 ? wert : null
}

function ausDefinition(definition: Record<string, unknown>): number | null {
  // Atlas Search (knnVector), wie diese Anwendung den Index anlegt.
  const felder = alsObjekt(alsObjekt(definition['mappings'])?.['fields'])
  const knn = alsObjekt(felder?.[VEKTOR_FELD])
  const ausKnn = positiveZahl(knn?.['dimensions'])
  if (ausKnn !== null) return ausKnn
  // Atlas Vector Search (Typ vectorSearch).
  const liste = definition['fields']
  if (Array.isArray(liste)) {
    for (const eintrag of liste) {
      const feld = alsObjekt(eintrag)
      if (feld?.['path'] === VEKTOR_FELD) return positiveZahl(feld['numDimensions'])
    }
  }
  return null
}

/**
 * Dimension aus einem Eintrag von `listSearchIndexes`; `null`, wenn die
 * Definition sie nicht lesbar traegt (dann entscheidet der Aufrufer, laut).
 */
export function dimensionDesIndex(index: unknown): number | null {
  const eintrag = alsObjekt(index)
  if (!eintrag) return null
  for (const schluessel of ['latestDefinition', 'definition']) {
    const definition = alsObjekt(eintrag[schluessel])
    if (!definition) continue
    const dimension = ausDefinition(definition)
    if (dimension !== null) return dimension
  }
  return null
}

/** Fehlertext bei Abweichung — beide Werte und was zu tun ist. */
export function dimensionsFehlerText(args: { collectionName: string; imIndex: number; erwartet: number }): string {
  return (
    `Vektor-Suchindex der Sammlung "${args.collectionName}" hat ${args.imIndex} Dimensionen, ` +
    `die Library-Konfiguration verlangt ${args.erwartet} (chat.embeddings.dimensions). ` +
    'Neue Vektoren waeren nicht suchbar, Fragen scheitern. Entweder die Dimension der Konfiguration ' +
    `auf ${args.imIndex} setzen oder den Index loeschen, neu anlegen und alle Dokumente neu einbetten (index_aktualisieren).`
  )
}

/**
 * Wirft, wenn der vorhandene Index eine andere Dimension hat als erwartet.
 * Ist die Dimension nicht lesbar, wird das ausdruecklich gemeldet und nicht
 * geworfen: Aeltere Atlas-Antworten tragen die Definition nicht immer mit.
 */
export function pruefeIndexDimension(args: { index: unknown; erwartet: number; collectionName: string }): void {
  const imIndex = dimensionDesIndex(args.index)
  if (imIndex === null) {
    console.warn(
      `[vector-repo] Dimension des Suchindex von "${args.collectionName}" nicht lesbar ` +
      `(keine Definition in listSearchIndexes) — Abgleich mit ${args.erwartet} nicht moeglich`,
    )
    return
  }
  if (imIndex !== args.erwartet) {
    throw new Error(dimensionsFehlerText({ collectionName: args.collectionName, imIndex, erwartet: args.erwartet }))
  }
}
