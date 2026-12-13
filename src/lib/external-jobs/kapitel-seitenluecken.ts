/**
 * @fileoverview Seitenlücken zwischen aufeinanderfolgenden Kapiteln schließen.
 *
 * @description
 * Liefert das Modell Kapitel, deren Seitenbereiche nicht aneinander
 * anschließen, zieht diese Sicherung das Ende eines Kapitels bis vor den
 * Beginn des nächsten. Sie stammt aus der Template-Phase und gilt für
 * Vorlagen, deren Kapitelliste das ganze Werk abdecken soll.
 *
 * NICHT für Buch-Vorlagen (`chapters_from_source: true`): Dort stehen nur
 * Einträge mit Zusammenfassung in der Gliederung. Die Lücke, die ein
 * weggelassenes Register oder eine Anmerkungsliste hinterlässt, ist gewollt;
 * sie zu schließen, schlägt dem Kapitel davor fremde Seiten zu (Befund
 * 13.12.2026: „Anhang" S. 318–339 wurde zu 318–389, pageCount blieb 22).
 * Den Aufruf entscheidet phase-template.ts.
 *
 * @module external-jobs
 */

type Kapitel = Record<string, unknown>

function zahl(wert: unknown): number | undefined {
  return typeof wert === 'number' ? wert : undefined
}

/**
 * Ändert die Kapitel an Ort und Stelle: `endPage` bis vor den Beginn des
 * nächsten Kapitels (nach `order`, sonst Reihenfolge der Liste) und
 * `pageCount`, wo es fehlt. Ein vorhandenes `pageCount` bleibt unberührt —
 * wie vor dem Auslagern.
 */
export function schliesseSeitenluecken(chapters: Kapitel[]): void {
  if (chapters.length < 2) return
  const sortiert = chapters.map((c, i) => ({ c, i }))
  sortiert.sort((a, b) => {
    const ao = zahl(a.c.order) ?? Number.MAX_SAFE_INTEGER
    const bo = zahl(b.c.order) ?? Number.MAX_SAFE_INTEGER
    return ao === bo ? a.i - b.i : ao - bo
  })
  for (let i = 0; i < sortiert.length - 1; i++) {
    const cur = sortiert[i].c
    const ende = zahl(cur.endPage)
    const naechsterStart = zahl(sortiert[i + 1].c.startPage)
    if (ende !== undefined && naechsterStart !== undefined && ende < naechsterStart - 1) cur.endPage = naechsterStart - 1
    const start = zahl(cur.startPage)
    const neuesEnde = zahl(cur.endPage)
    if (zahl(cur.pageCount) === undefined && start !== undefined && neuesEnde !== undefined) {
      cur.pageCount = Math.max(1, neuesEnde - start + 1)
    }
  }
}
