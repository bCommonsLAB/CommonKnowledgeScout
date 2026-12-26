'use client'

/** Im Entfernen-Dialog: Der Zugang im Speicher endet nicht mit. */

import { useTranslation } from '@ks/i18n/react'
import type { ZugriffSpeicher } from '@/lib/storage/types'

export function OrdnerHinweis({ name, speicher }: { name: string; speicher: ZugriffSpeicher | undefined }) {
  const { t } = useTranslation()
  if (!speicher) return null
  return <span className="mt-2 block font-medium text-foreground">{t('zugriff.entfernen', { name, im: t(`zugriff.speicher.${speicher}.im`) })}</span>
}
