'use client'

/** „Was wir nicht sehen können“; die Zeile zur Technik steht immer da. */

import { Files, HelpCircle, Link2, Settings, Users, type LucideIcon } from 'lucide-react'
import type { NichtSichtbar, ZugriffeAnsicht } from '@/types/library-zugriffe'
import { Karte } from './karte'
import type { Worte } from './worte'

const SYMBOL: Readonly<Record<NichtSichtbar['art'], LucideIcon>> = { gruppe: Users, link: Link2, unbekannte_art: HelpCircle, teile: Files, technik: Settings }

export function NichtSichtbarKarte({ a, w }: { a: ZugriffeAnsicht; w: Worte }) {
  const { t } = w
  const s = w.speicher(a.speicher)
  const u = (schluessel: string, params: Record<string, string> = {}) => t(`zugriff.unsichtbar.${schluessel}`, { ...s, ...params })
  const texte = (n: NichtSichtbar): [string, string] => {
    switch (n.art) {
      case 'gruppe': return [n.name ? u('gruppe', { gruppe: t('zugriff.gruppe', { name: n.name }) }) : u('gruppeOhne'), u('gruppeText')]
      case 'link': return [u('link'), u(n.aendern ? 'linkAendern' : 'linkLesen')]
      case 'unbekannte_art': return [u('unbekannte_art'), u('unbekannteText')]
      case 'teile': return [u('teile'), u('teileText')]
      case 'technik': return [u('technik'), u('technikText')]
      default: {
        const unbekannt: never = n
        throw new Error(`Unbekannter Eintrag: ${JSON.stringify(unbekannt)}`)
      }
    }
  }
  return (
    <Karte titel={u('titel')}>
      <ul className="space-y-3">
        {a.nichtSichtbar.map((n, i) => {
          const Symbol = SYMBOL[n.art]
          const [titel, text] = texte(n)
          return (
            <li key={i} className="flex gap-3">
              <Symbol className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 break-words">
                <p className="font-medium">{titel}</p>
                <p className="text-muted-foreground">{text}</p>
              </div>
            </li>
          )
        })}
      </ul>
    </Karte>
  )
}
