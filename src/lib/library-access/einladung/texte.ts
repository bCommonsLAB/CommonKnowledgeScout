/** Woerter fuer Mails und Meldungen rund um Einladungen (die Oberflaeche uebersetzt selbst). */

import type { EinladeRolle } from '@/types/library-einladung'

export const OHNE_NAMEN = 'Person ohne Namen'

const ALS: Readonly<Record<EinladeRolle, string>> = {
  reader: 'als Gast', 'co-creator': 'als Co-Creator', contributor: 'als mitwirkende Person', moderator: 'für die Moderation',
}
const DARF: Readonly<Record<EinladeRolle, string>> = {
  reader: 'Gäste lesen, stellen Fragen und kommentieren. Sie ändern nichts.',
  'co-creator': 'Co-Creators arbeiten voll mit. Sie dürfen auch Dateien anderer ändern und löschen.',
  contributor: 'Mitwirkende reichen Beiträge ein. Sie veröffentlichen nichts selbst.',
  moderator: 'Die Moderation entscheidet über Zugriffsanfragen und lädt Gäste ein.',
}

export const rolleAls = (rolle: EinladeRolle): string => ALS[rolle]
const FELDPFLEGE = 'Dazu pflegen sie freigegebene Felder in der Galerie. Das Archiv bleibt für sie zu.'
export const rolleDarf = (rolle: EinladeRolle, feldpflege = false): string => (feldpflege ? `${DARF[rolle]} ${FELDPFLEGE}` : DARF[rolle])
