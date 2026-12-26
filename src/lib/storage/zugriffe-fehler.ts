/** Stoerungen beim Lesen der Freigaben, einheitlich fuer alle Provider. */

import type { ZugriffEintrag, ZugriffFehlerGrund } from './types'

export class ZugriffeLesefehler extends Error {
  constructor(readonly grund: ZugriffFehlerGrund, message: string) {
    super(message)
    this.name = 'ZugriffeLesefehler'
  }
}

/** Grund zu einem HTTP-Status, der kein Erfolg ist. `fehlt404`: 404 heisst „Ordner fehlt“. */
export function grundAusStatus(status: number, fehlt404: boolean): ZugriffFehlerGrund {
  if (status === 401 || status === 403) return 'abgelehnt'
  if (status === 404 && fehlt404) return 'ordner_fehlt'
  if (status === 429 || status >= 500) return 'nicht_erreichbar'
  return 'unerwartete_antwort'
}

/** Dieselbe Person oder Gruppe ueber mehrere Freigaben: ein Eintrag mit dem staerksten Recht. */
export function zusammengefasst(eintraege: ZugriffEintrag[]): ZugriffEintrag[] {
  const je = new Map<string, ZugriffEintrag>()
  for (const e of eintraege) {
    const schluessel = `${e.art}:${e.kennung}`
    const alt = je.get(schluessel)
    if (!alt) { je.set(schluessel, e); continue }
    je.set(schluessel, {
      ...alt,
      name: alt.name ?? e.name,
      email: alt.email ?? e.email,
      recht: alt.recht === 'aendern' || e.recht === 'aendern' ? 'aendern' : 'lesen',
      herkunft: alt.herkunft === 'ordner' || e.herkunft === 'ordner' ? 'ordner' : 'uebergeordnet',
    })
  }
  return [...je.values()]
}
