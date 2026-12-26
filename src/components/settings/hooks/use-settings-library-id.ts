import { parseAsString, useQueryState } from 'nuqs'
import { useActiveLibraryId } from '@ks/shell/react'

/** Library einer Einstellungsseite: aus dem Link einer Mail (`?library=`), sonst die aktive. */
export function useSettingsLibraryId(): string {
  const [ausLink] = useQueryState('library', parseAsString)
  const aktiv = useActiveLibraryId()
  return ausLink || aktiv
}
