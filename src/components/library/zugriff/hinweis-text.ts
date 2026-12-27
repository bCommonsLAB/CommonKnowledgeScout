/** Titel und Text des einen Hinweises. Gelb heisst: Da ist etwas zu tun oder unklar gescheitert. */

import type { ZugriffeAnsicht, ZugriffHinweis } from '@/types/library-zugriffe'
import type { Worte } from './worte'

export type Ton = 'gelb' | 'gruen' | 'ruhig'
export interface HinweisText { ton: Ton; titel: string; text: string }

export function hinweisText(a: ZugriffeAnsicht, w: Worte): HinweisText {
  const { t } = w
  const s = w.speicher(a.speicher)
  const owner = w.person(a.owner.name)
  const zugang = w.person(a.zugangVon.name)
  const h = a.hinweis
  /** Sich selbst muss niemand fragen. */
  const frag = (schluessel: 'frag' | 'fragKurz') => (a.owner.ich ? '' : ` ${t(`zugriff.hinweis.${schluessel}`, owner)}`)
  switch (h.art) {
    case 'fremde': return fremde(h, w, s)
    case 'ungeklaert': return ungeklaert(h.personen, w, s)
    case 'andere': return { ton: 'ruhig', titel: t('zugriff.hinweis.andere.titel'), text: andere(h, w) + frag('frag') }
    case 'passt': return { ton: 'gruen', titel: t('zugriff.hinweis.passt.titel'), text: a.zugangVon.gast ? t('zugriff.hinweis.passt.gast', zugang) : t('zugriff.hinweis.passt.text') }
    case 'fehler': return {
      ton: 'gelb', titel: t('zugriff.hinweis.fehler.titel'),
      text: `${t(`zugriff.hinweis.fehler.${h.grund}`, { ...s, ...zugang })} ${a.geprueftAm ? t('zugriff.hinweis.fehler.alterStand', { wann: w.wann(a.geprueftAm) }) : t('zugriff.hinweis.fehler.keinStand')}`,
    }
    case 'unvollstaendig': return { ton: 'ruhig', titel: t('zugriff.hinweis.unvollstaendig.titel'), text: unvollstaendig(h.weil, a, w) }
    case 'nie_geprueft': return { ton: 'ruhig', titel: t('zugriff.hinweis.nie_geprueft.titel'), text: t('zugriff.hinweis.nie_geprueft.text') }
    case 'nicht_moeglich': return { ton: 'ruhig', titel: t('zugriff.hinweis.nicht_moeglich.titel'), text: t(`zugriff.hinweis.nicht_moeglich.${h.grund}`, s) + frag('fragKurz') }
    default: {
      const unbekannt: never = h
      throw new Error(`Unbekannter Hinweis: ${JSON.stringify(unbekannt)}`)
    }
  }
}

function fremde(h: Extract<ZugriffHinweis, { art: 'fremde' }>, w: Worte, s: ReturnType<Worte['speicher']>): HinweisText {
  const eine = h.personen.length === 1
  const ohneName = h.personen.some((p) => !p.name && !p.email)
  const namen = w.aufzaehlung(h.personen.map((p) => p.name ?? p.email ?? w.t('zugriff.hinweis.fremde.jemand')))
  const text = eine && !ohneName ? 'textEine' : 'textMehrere'
  return {
    ton: 'gelb',
    titel: w.t(`zugriff.hinweis.fremde.${eine ? 'eine' : 'mehrere'}.${h.kann}`, { namen }),
    text: w.t(`zugriff.hinweis.fremde.${text}`, { ...s, namen })
      + (h.ungeklaert === 0 ? '' : ` ${h.ungeklaert === 1 ? w.t('zugriff.hinweis.ungeklaert.weitereEine') : w.t('zugriff.hinweis.ungeklaert.weitere', { anzahl: h.ungeklaert })}`),
  }
}

function ungeklaert(personen: Array<{ name: string | null }>, w: Worte, s: ReturnType<Worte['speicher']>): HinweisText {
  const form = personen.length === 1 ? 'eine' : 'mehrere'
  const namen = w.aufzaehlung(personen.map((p) => p.name ?? w.t('zugriff.hinweis.fremde.jemand')))
  return { ton: 'gelb', titel: w.t(`zugriff.hinweis.ungeklaert.${form}`, { namen }), text: w.t(`zugriff.hinweis.ungeklaert.${form}Text`, { ...s, namen }) }
}

function andere(h: Extract<ZugriffHinweis, { art: 'andere' }>, { t, aufzaehlung }: Worte): string {
  const personen = h.personen === 0 ? [] : [h.personen === 1 ? t('zugriff.hinweis.andere.personEine') : t('zugriff.hinweis.andere.personen', { anzahl: h.personen })]
  const gruppen = h.gruppen === 0 ? [] : [h.gruppen === 1 ? t(`zugriff.hinweis.andere.${personen.length > 0 ? 'undGruppeEine' : 'gruppeEine'}`) : t('zugriff.hinweis.andere.gruppen', { anzahl: h.gruppen })]
  const satz = `${h.personen + h.gruppen === 1 ? 'eine' : 'mehrere'}${h.unklar ? 'Unklar' : ''}`
  return t(`zugriff.hinweis.andere.${satz}`, { wer: aufzaehlung([...personen, ...gruppen]) })
}

function unvollstaendig(weil: Extract<ZugriffHinweis, { art: 'unvollstaendig' }>['weil'], a: ZugriffeAnsicht, w: Worte): string {
  const besitzer = a.sicht === 'voll' ? a.ordner.besitzerName : null
  if (weil === 'fremder_ordner' && !besitzer) return w.t('zugriff.hinweis.unvollstaendig.fremder_ordner_ohne')
  return w.t(`zugriff.hinweis.unvollstaendig.${weil}`, w.person(besitzer))
}
