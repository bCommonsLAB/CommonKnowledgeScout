'use client'

/** Fassung fuer Lesende und Mitwirkende: alles untereinander, ohne Pruefen-Knopf, ohne Namen nicht Eingeladener. */

import { initialen } from '@/components/library/dabei/initialen'
import type { ZugriffeEinfach } from '@/types/library-zugriffe'
import { HinweisKasten } from './hinweis-kasten'
import { hinweisText } from './hinweis-text'
import { InitialenKreis, Karte } from './karte'
import { NichtSichtbarKarte } from './nicht-sichtbar'
import type { Worte } from './worte'

export function SichtEinfach({ a, w }: { a: ZugriffeEinfach; w: Worte }) {
  const { t } = w
  const zugang = w.person(a.zugangVon.name)
  const anzahl = a.personen.length
  const rolle = (p: ZugriffeEinfach['personen'][number]) =>
    p.rolle === 'owner' && a.ordner.besitz === 'owner' ? t('zugriff.personen.raumUndOrdner', w.person(p.name)) : t(`zugriff.raum.${p.rolle}`, w.person(p.name))
  return (
    <>
      <Karte titel={anzahl === 1 ? t('zugriff.personen.dabeiEine') : t('zugriff.personen.dabei', { anzahl })}>
        <ul className="space-y-3">
          {a.personen.map((p, i) => (
            <li key={i} className="flex items-center gap-3">
              <InitialenKreis>{initialen(p.name)}</InitialenKreis>
              <div className="min-w-0 break-words">
                <p className="font-medium">{p.name ?? t('einladung.ohneNamen')}{p.ich ? <span className="font-normal text-muted-foreground"> ({t('dabei.du')})</span> : null}</p>
                <p className="text-muted-foreground">{rolle(p)}</p>
              </div>
            </li>
          ))}
        </ul>
      </Karte>
      <HinweisKasten hinweis={hinweisText(a, w)} />
      <Karte titel={t('zugriff.dateien.titel')}>
        <p>
          {a.speicher === 'rechner' ? t('zugriff.dateien.rechner') : t('zugriff.dateien.einfach', { ...w.speicher(a.speicher), ...zugang })}
          {a.ordner.besitz === 'andere' && !a.zugangVon.gast ? ` ${t('zugriff.dateien.gehoertAnderen')}` : ''}
        </p>
      </Karte>
      <NichtSichtbarKarte a={a} w={w} />
      {a.speicher === 'rechner' ? null : <p className="text-[15px] text-muted-foreground">{a.geprueftAm ? t('zugriff.zuletzt', { wann: w.wann(a.geprueftAm) }) : t('zugriff.nieGeprueft')}</p>}
    </>
  )
}
