/** Texte der Mails rund um Gast-Libraries. Der Gast erfaehrt nie die Adresse des Gastgebers. */

import { appAdresse } from '@/lib/services/library-mails'
import type { EinladeRolle } from '@/types/library-einladung'
import type { GastEintrag } from './meldungen'

interface GastMail {
  /** Sonst geht sie an den Gastgeber. */
  anGast: boolean
  betreff: string
  absaetze: string[]
  links: Array<{ text: string; url: string }>
}

const NICHTS_TUN = 'Sie müssen nichts tun. Wenn Sie nicht einverstanden sind, können Sie den Zugriff jederzeit beenden.'

const ALS: Record<EinladeRolle, string> = {
  reader: 'zum Mitlesen', 'co-creator': 'zum Mitarbeiten', contributor: 'zum Beitragen', moderator: 'zum Moderieren',
}

function eingeladen(eintraege: GastEintrag[]): string {
  const zahl = new Map<EinladeRolle, number>()
  for (const e of eintraege) if (e.was === 'eingeladen') zahl.set(e.rolle, (zahl.get(e.rolle) ?? 0) + 1)
  return [...zahl].map(([rolle, n]) => `${n === 1 ? '1 Person' : `${n} Personen`} ${ALS[rolle]}`).join(', ')
}

export function baueGastMail(eintraege: GastEintrag[], namen: { gast: string | null; gastgeber: string | null }): GastMail {
  const e = eintraege[0]
  const gast = namen.gast ? `${namen.gast} (${e.gast})` : e.gast
  const gastgeber = namen.gastgeber ?? 'Die Person, bei der die Dateien liegen,'
  const verwalten = [{ text: 'Gäste in meinem Speicher ansehen', url: appAdresse('/settings/account/storage-connections#gaeste') }]
  const oeffnen = [{ text: 'KnowledgeScout öffnen', url: appAdresse('/library') }]
  switch (e.was) {
    case 'angelegt': return {
      anGast: false, links: verwalten, betreff: `Neue Gast-Library in Ihrem Speicher: „${e.library}“`,
      absaetze: [
        `${gast} hat die Library „${e.library}“ in Ihrem Speicher angelegt.`,
        `Die Dateien liegen im Ordner „${e.ordner}“. Gespeichert wird mit Ihrem Zugang, in Ihrem Speicher steht deshalb Ihr Name.`,
        'Wir schreiben Ihnen auch, wenn die Library veröffentlicht wird oder dort weitere Personen eingeladen werden.',
        NICHTS_TUN,
      ],
    }
    case 'oeffentlich': return {
      anGast: false, links: verwalten, betreff: `Gast-Library „${e.library}“ ist jetzt auch für Fremde sichtbar`,
      absaetze: [`Die Library „${e.library}“ von ${gast} liegt in Ihrem Speicher. Personen ohne Einladung können jetzt etwas daraus sehen.`, NICHTS_TUN],
    }
    case 'eingeladen': return {
      anGast: false, links: verwalten, betreff: `Neue Einladungen zur Gast-Library „${e.library}“`,
      absaetze: [
        `Die Library „${e.library}“ von ${gast} liegt in Ihrem Speicher. Dorthin wurde eingeladen: ${eingeladen(eintraege)}.`,
        'Wer dort mitarbeitet, speichert ebenfalls mit Ihrem Zugang, aber nur im Ordner dieser Library.',
        NICHTS_TUN,
      ],
    }
    case 'geloescht': return {
      anGast: false, links: verwalten, betreff: `Gast-Library „${e.library}“ gelöscht`,
      absaetze: [`${gast} hat die Library „${e.library}“ gelöscht. Die Dateien liegen noch in Ihrem Speicher, im Ordner „${e.ordner}“. Brauchen Sie sie nicht mehr, können Sie den Ordner löschen.`],
    }
    case 'beendet': return {
      anGast: true, links: oeffnen, betreff: `Zugang zu den Dateien von „${e.library}“ beendet`,
      absaetze: [
        `${gastgeber} hat den Zugang zum Speicher Ihrer Library „${e.library}“ beendet.`,
        'Die Dateien sind nicht gelöscht, aber Sie können sie in KnowledgeScout nicht mehr öffnen. Bitte sprechen Sie miteinander, wenn Sie sie noch brauchen.',
      ],
    }
    case 'erlaubt': return {
      anGast: true, links: oeffnen, betreff: `Zugang zu den Dateien von „${e.library}“ wieder offen`,
      absaetze: [`${gastgeber} hat den Zugang zum Speicher Ihrer Library „${e.library}“ wieder erlaubt. Sie können weiterarbeiten.`],
    }
    default: {
      const unbekannt: never = e
      throw new Error(`Unbekanntes Gast-Ereignis: ${JSON.stringify(unbekannt)}`)
    }
  }
}
