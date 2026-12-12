/**
 * Gliedert die Kapitel eines Buchs für die Ansicht: Überblicks-Einträge
 * (`overview: true`) werden Hauptpunkte, die tieferen Einträge danach klappen
 * darunter auf. Einträge ohne Überblick auf gleicher oder höherer Ebene
 * (Teil-Überschriften, Register, Dank) stehen für sich.
 *
 * Ohne Markierung (ältere Dokumente) bleibt jede Zeile ein eigener Punkt —
 * die Ansicht sieht dann aus wie vor der Überblicksebene.
 */

export interface KapitelZeile {
  level: number;
  overview?: boolean;
}

export interface KapitelGruppe<T extends KapitelZeile> {
  kopf: T;
  unter: T[];
}

export function kapitelGruppen<T extends KapitelZeile>(kapitel: readonly T[]): KapitelGruppe<T>[] {
  const markiert = kapitel.some((k) => typeof k.overview === 'boolean');
  if (!markiert) return kapitel.map((k) => ({ kopf: k, unter: [] }));

  const gruppen: KapitelGruppe<T>[] = [];
  let offen: KapitelGruppe<T> | null = null;
  for (const k of kapitel) {
    if (k.overview === true) {
      offen = { kopf: k, unter: [] };
      gruppen.push(offen);
      continue;
    }
    if (offen && offen.kopf.level < k.level) {
      offen.unter.push(k);
      continue;
    }
    // Steht neben dem Überblick, nicht darunter: eigene Zeile, schließt die Gruppe.
    offen = null;
    gruppen.push({ kopf: k, unter: [] });
  }
  return gruppen;
}
