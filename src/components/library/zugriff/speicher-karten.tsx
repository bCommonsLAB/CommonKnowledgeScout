'use client'

/** „Wo liegen die Dateien?“ und „Unter welchem Namen wird gespeichert?“, gleich hoch nebeneinander. */

import { Folder } from 'lucide-react'
import type { ZugriffeVoll } from '@/types/library-zugriffe'
import { BlauerKasten, Karte } from './karte'
import type { Worte } from './worte'

export function SpeicherKarten({ a, w }: { a: ZugriffeVoll; w: Worte }) {
  const { t } = w
  const zugang = w.person(a.zugangVon.name)
  const s = w.speicher(a.speicher)
  const rechner = a.speicher === 'rechner'
  const ordner = a.ordner.name ? `, ${t('zugriff.ordnerName', { name: a.ordner.name })}` : a.ordner.besitz !== 'unbekannt' ? `, ${t('zugriff.ganzerSpeicher')}` : ''
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Karte titel={t('zugriff.dateien.titel')}>
        <BlauerKasten symbol={<Folder className="h-5 w-5 shrink-0" aria-hidden />}>
          <span className="font-medium">{t('zugriff.dateien.ort', { ...s, ...zugang })}{ordner}</span>
        </BlauerKasten>
        <p>{rechner ? t('zugriff.dateien.rechner') : besitzSatz(a, w)}</p>
      </Karte>
      <Karte titel={t('zugriff.speichern.titel')}>
        <BlauerKasten>
          <p className="font-medium">{t('zugriff.speichern.speichert', w.person(a.speichern.person.name))}</p>
          <p>{rechner ? t('zugriff.speichern.rechnerOrdner') : t('zugriff.speichern.imOrdner', { konto: w.person(a.speichern.konto).name })}</p>
        </BlauerKasten>
        <p>{rechner ? t('zugriff.speichern.rechnerText') : t('zugriff.speichern.text', zugang)}</p>
      </Karte>
    </div>
  )
}

function besitzSatz(a: ZugriffeVoll, w: Worte): string {
  switch (a.ordner.besitz) {
    case 'owner': return w.t('zugriff.dateien.gehoert', w.person(a.owner.name))
    case 'andere': return a.ordner.besitzerName ? w.t('zugriff.dateien.gehoert', w.person(a.ordner.besitzerName)) : w.t('zugriff.dateien.gehoertAnderen')
    case 'unbekannt': return w.t('zugriff.dateien.besitzUnbekannt')
    default: {
      const unbekannt: never = a.ordner.besitz
      throw new Error(`Unbekannter Besitz: ${String(unbekannt)}`)
    }
  }
}
