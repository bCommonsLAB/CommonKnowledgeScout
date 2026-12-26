'use client'

/** Eingang zu „Wer hat Zugriff?“ (bei „Wer ist dabei?“ und in der Verwaltung). */

import Link from 'next/link'
import { KeyRound } from 'lucide-react'
import { useTranslation } from '@ks/i18n/react'
import { cn } from '@/lib/utils'

export const zugriffPfad = (libraryId: string): string => `/library/zugriff?library=${encodeURIComponent(libraryId)}`

export function ZugriffLink({ libraryId, className, onClick }: { libraryId: string; className?: string; onClick?: () => void }) {
  const { t } = useTranslation()
  return (
    <Link href={zugriffPfad(libraryId)} onClick={onClick} className={cn('inline-flex items-center gap-2 text-sm font-medium underline-offset-4 hover:underline', className)}>
      <KeyRound className="h-4 w-4 shrink-0" aria-hidden />{t('zugriff.link')}
    </Link>
  )
}
