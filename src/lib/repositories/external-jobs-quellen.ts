import type { QuelleMitInhalt } from './external-jobs-speicher'

/** Fasst Auftraege je Quelle zusammen: juengster Stand, juengster bekannter Name. Rein, fuer beide Datenbanken. */
export function jeQuelle(auftraege: ReadonlyArray<{ sourceId: string | null; name: string | null; zuletzt: Date }>): QuelleMitInhalt[] {
  const aus = new Map<string, QuelleMitInhalt>()
  for (const { sourceId, name, zuletzt } of [...auftraege].sort((a, b) => a.zuletzt.getTime() - b.zuletzt.getTime())) {
    if (sourceId) aus.set(sourceId, { sourceId, name: name || (aus.get(sourceId)?.name ?? null), zuletzt })
  }
  return [...aus.values()]
}
