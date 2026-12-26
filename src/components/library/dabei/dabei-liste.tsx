'use client'

/** Inhalt von „Wer ist dabei?“: Personen, darunter offene Einladungen (nur fuer Einladende). */

import { useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { Button } from '@ks/ui'
import { useTranslation } from '@ks/i18n/react'
import { einladungsPfad, rufe } from '@/components/einladung/anfrage'
import { EinwaendeHinweis } from '@/components/einladung/einwaende-hinweis'
import { ConfirmActionDialog } from '@/components/shared/confirm-action-dialog'
import type { Dabei, DabeiPerson, OffeneEinladung } from '@/types/library-dabei'
import { OrdnerHinweis } from '@/components/library/zugriff/ordner-hinweis'
import { initialen } from './initialen'

interface Props {
  libraryId: string
  dabei: Dabei
  onGeaendert: () => void
}

export function DabeiListe({ libraryId, dabei, onGeaendert }: Props) {
  const { t } = useTranslation()
  const [laeuft, setLaeuft] = useState<string | null>(null)

  async function nimmZurueck(einladungId: string) {
    setLaeuft(einladungId)
    try {
      const { ergebnis } = await rufe<{ ergebnis: 'zurueckgezogen' | 'entfernt' }>(einladungsPfad(libraryId, `/${encodeURIComponent(einladungId)}`), 'DELETE')
      toast.success(t(`dabei.${ergebnis}`))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    } finally {
      setLaeuft(null)
      // Auch nach einem Fehler: meist hat sich der Stand inzwischen geaendert.
      onGeaendert()
    }
  }

  const zeile = (p: DabeiPerson | OffeneEinladung, i: number) => {
    const offen = 'seit' in p
    const adresse = offen ? p.adresse : undefined
    const name = p.name ?? adresse ?? t('einladung.ohneNamen')
    const art = offen ? 'zurueckziehen' : 'entfernen'
    const id = p.einladungId
    return (
      <li key={id ?? i} className="flex gap-3 px-4 py-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium" aria-hidden>{initialen(p.name)}</span>
        <div className="min-w-0 flex-1 text-sm">
          <div className="break-words font-medium">{name}{!offen && p.ich ? <span className="font-normal text-muted-foreground"> ({t('dabei.du')})</span> : null}</div>
          <div className="text-xs text-muted-foreground">
            {t(`dabei.rollen.${p.rolle}`)}{!offen && p.begleitet ? `, ${t('dabei.begleitet')}` : ''}
            {p.eingeladenVon ? ` · ${t('dabei.eingeladenVon', { name: p.eingeladenVon.name ?? t('einladung.ohneNamen') })}` : ''}
          </div>
          {adresse && p.name ? <div className="break-all text-xs text-muted-foreground">{adresse}</div> : null}
          <EinwaendeHinweis einwaende={p.einwaende} />
          {offen && p.einwandId ? (
            <Link className="text-xs underline underline-offset-2" href={`/einladung/einwand?library=${encodeURIComponent(libraryId)}&einladung=${encodeURIComponent(p.einwandId)}`}>
              {t('einladung.einwand.titel')}
            </Link>
          ) : null}
        </div>
        {id ? (
          <ConfirmActionDialog
            destructive
            title={t(`dabei.${art}.titel`, { name })}
            description={<>{t(`dabei.${art}.text`)}<OrdnerHinweis name={name} speicher={p.oeffnetOrdner} /></>}
            confirmLabel={t(`dabei.${art}.knopf`)}
            onConfirm={() => void nimmZurueck(id)}
            trigger={<Button size="sm" variant="ghost" className="h-7 shrink-0 px-2 text-xs" disabled={laeuft === id}>{t(`dabei.${art}.knopf`)}</Button>}
          />
        ) : null}
      </li>
    )
  }

  return (
    <div className="py-1">
      <ul>{dabei.personen.map(zeile)}</ul>
      {dabei.offen && dabei.offen.length > 0 ? (
        <>
          <h3 className="border-t px-4 pb-1 pt-3 text-xs font-medium text-muted-foreground">{t('dabei.offen')}</h3>
          <ul>{dabei.offen.map(zeile)}</ul>
        </>
      ) : null}
    </div>
  )
}
