/**
 * @fileoverview Speicher je Library: Sammlungen der Datenbank den Libraries
 * zuordnen und Monatskosten nach Groesse aufteilen — reine Rechnung, ohne
 * Datenbank.
 *
 * Zuordnung: Die Vektor-Sammlung steht in der Library-Config
 * (`chat.vectorStore.collectionName`); alle anderen Sammlungen je Library
 * heissen `<praefix>__<libraryId>`. Was ein `__` traegt, aber zu keiner
 * bekannten Library gehoert, ist VERWAIST und wird als solches gezeigt — nicht
 * still den gemeinsamen Sammlungen zugeschlagen.
 *
 * „Belegt" = Daten auf der Platte (komprimiert) + Indizes. Der Atlas-
 * Vektorindex liegt ausserhalb der Sammlung und fehlt in diesen Zahlen.
 */

/** Kennzahlen einer Sammlung aus `$collStats`. */
export interface SammlungStat {
  name: string
  dokumente: number
  /** Unkomprimierte Groesse der Dokumente (BSON). */
  datenBytes: number
  /** Belegter Platz der Dokumente auf der Platte (komprimiert). */
  speicherBytes: number
  indexBytes: number
}

export interface LibraryKennung {
  id: string
  label: string
  ownerEmail: string
  /** null = die Library hat (noch) keine Vektor-Sammlung in der Config. */
  vektorSammlung: string | null
}

/** Bekannte Praefixe der Sammlungen je Library und ihre Anzeige-Namen. */
export const SAMMLUNGS_ROLLEN: Record<string, string> = {
  doc_meta: 'Dokumente, Textbausteine, Embeddings',
  shadow_twins: 'Shadow Twins (Transkripte, Transformationen)',
  transcript_segments: 'Transkript-Segmente',
  doc_relations: 'Beziehungen zwischen Dokumenten',
  agent_view_coverage: 'Agentensicht: Abdeckung',
  agent_view_worklists: 'Agentensicht: Arbeitslisten',
  agent_view_sitzungen: 'Agentensicht: Sitzungen',
  archive_item_properties: 'Archiv-Eigenschaften',
}
export const ROLLE_VEKTOREN = SAMMLUNGS_ROLLEN.doc_meta

export interface SammlungZeile extends SammlungStat {
  /** Anzeige-Name der Rolle; bei unbekanntem Praefix der Praefix selbst. */
  rolle: string
  rolleBekannt: boolean
  belegtBytes: number
}

export interface LibrarySpeicher {
  library: LibraryKennung
  sammlungen: SammlungZeile[]
  dokumente: number
  datenBytes: number
  speicherBytes: number
  indexBytes: number
  belegtBytes: number
}

export interface SpeicherUebersicht {
  libraries: LibrarySpeicher[]
  /** Sammlungen ohne Library-Bezug im Namen (Jobs, Fragen-Log, Konten …). */
  gemeinsam: SammlungZeile[]
  /** `<praefix>__<id>` ohne bekannte Library, oder von mehreren Libraries beansprucht. */
  verwaist: SammlungZeile[]
  /** Vektor-Sammlungen, die mehr als eine Library nennt — nicht eindeutig zuzuordnen. */
  mehrfachBeansprucht: Array<{ name: string; libraryIds: string[] }>
  summe: { libraries: number; gemeinsam: number; verwaist: number; gesamt: number }
}

const belegt = (s: SammlungStat): number => s.speicherBytes + s.indexBytes

/** Wie `computeDocMetaCollectionName` Library-Ids in Sammlungsnamen schreibt. */
const sicher = (id: string): string => id.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 60)

function zeile(s: SammlungStat, praefix: string | null): SammlungZeile {
  const bekannt = praefix !== null && praefix in SAMMLUNGS_ROLLEN
  return { ...s, rolle: bekannt ? SAMMLUNGS_ROLLEN[praefix] : (praefix ?? s.name), rolleBekannt: bekannt, belegtBytes: belegt(s) }
}

export function speicherZuordnen(sammlungen: ReadonlyArray<SammlungStat>, libraries: ReadonlyArray<LibraryKennung>): SpeicherUebersicht {
  const proLibrary = new Map<string, LibrarySpeicher>()
  for (const library of libraries) {
    proLibrary.set(library.id, { library, sammlungen: [], dokumente: 0, datenBytes: 0, speicherBytes: 0, indexBytes: 0, belegtBytes: 0 })
  }
  const nachSuffix = new Map<string, string>()
  const vektorAnspruch = new Map<string, string[]>()
  for (const l of libraries) {
    nachSuffix.set(l.id, l.id)
    nachSuffix.set(sicher(l.id), l.id)
    if (l.vektorSammlung) vektorAnspruch.set(l.vektorSammlung, [...(vektorAnspruch.get(l.vektorSammlung) ?? []), l.id])
  }

  const gemeinsam: SammlungZeile[] = []
  const verwaist: SammlungZeile[] = []
  const mehrfachBeansprucht: SpeicherUebersicht['mehrfachBeansprucht'] = []

  const buchen = (libraryId: string, z: SammlungZeile) => {
    const ziel = proLibrary.get(libraryId)
    if (!ziel) throw new Error(`speicherZuordnen: Library "${libraryId}" fehlt in der Liste`)
    ziel.sammlungen.push(z)
    ziel.dokumente += z.dokumente
    ziel.datenBytes += z.datenBytes
    ziel.speicherBytes += z.speicherBytes
    ziel.indexBytes += z.indexBytes
    ziel.belegtBytes += z.belegtBytes
  }

  for (const s of sammlungen) {
    const trenner = s.name.indexOf('__')
    const praefix = trenner > 0 ? s.name.slice(0, trenner) : null
    const anspruch = vektorAnspruch.get(s.name)
    if (anspruch && anspruch.length > 1) {
      mehrfachBeansprucht.push({ name: s.name, libraryIds: anspruch })
      verwaist.push(zeile(s, praefix))
      continue
    }
    if (anspruch) {
      buchen(anspruch[0], { ...zeile(s, praefix), rolle: ROLLE_VEKTOREN, rolleBekannt: true })
      continue
    }
    if (praefix === null) {
      gemeinsam.push(zeile(s, null))
      continue
    }
    // `doc_meta__<hash>__<id>` (per_tenant): die Id steht hinter dem LETZTEN Trenner.
    const rest = s.name.slice(trenner + 2)
    const libraryId = nachSuffix.get(rest) ?? nachSuffix.get(rest.slice(rest.lastIndexOf('__') + 2))
    if (libraryId) buchen(libraryId, zeile(s, praefix))
    else verwaist.push(zeile(s, praefix))
  }

  const liste = [...proLibrary.values()].sort((a, b) => b.belegtBytes - a.belegtBytes)
  for (const l of liste) l.sammlungen.sort((a, b) => b.belegtBytes - a.belegtBytes)
  const sum = (z: ReadonlyArray<{ belegtBytes: number }>) => z.reduce((n, x) => n + x.belegtBytes, 0)
  const summe = { libraries: sum(liste), gemeinsam: sum(gemeinsam), verwaist: sum(verwaist), gesamt: 0 }
  summe.gesamt = summe.libraries + summe.gemeinsam + summe.verwaist
  gemeinsam.sort((a, b) => b.belegtBytes - a.belegtBytes)
  verwaist.sort((a, b) => b.belegtBytes - a.belegtBytes)
  return { libraries: liste, gemeinsam, verwaist, mehrfachBeansprucht, summe }
}

export interface KostenAnteil {
  libraryId: string
  /** Anteil am belegten Platz ALLER Libraries (0..1). */
  anteil: number
  /** null, wenn keine Monatskosten angegeben sind. */
  kosten: number | null
}

/**
 * Teilt die Monatskosten (Server + Datenbank) im Verhaeltnis des belegten
 * Platzes auf die Libraries auf. Gemeinsame und verwaiste Sammlungen tragen
 * die Libraries damit anteilig mit. Belegt keine Library etwas, gibt es keine
 * Anteile — und keine erfundene Gleichverteilung.
 */
export function kostenAufteilen(libraries: ReadonlyArray<Pick<LibrarySpeicher, 'library' | 'belegtBytes'>>, monatsKosten: number | null): KostenAnteil[] {
  if (monatsKosten !== null && (!Number.isFinite(monatsKosten) || monatsKosten < 0)) {
    throw new Error(`kostenAufteilen: Monatskosten müssen eine Zahl ≥ 0 sein (hier: "${monatsKosten}")`)
  }
  const gesamt = libraries.reduce((n, l) => n + l.belegtBytes, 0)
  if (gesamt <= 0) return []
  return libraries.map((l) => {
    const anteil = l.belegtBytes / gesamt
    return { libraryId: l.library.id, anteil, kosten: monatsKosten === null ? null : anteil * monatsKosten }
  })
}
