/**
 * Loest einen relativen Pfad innerhalb eines Ordners auf und gibt den echten
 * Dateipfad zurueck. `null`, wenn es die Datei nicht gibt oder sie nicht in
 * diesem Ordner liegt. Auch Verknuepfungen werden aufgeloest.
 */
import { realpath } from 'fs/promises'
import { isAbsolute, relative, resolve, sep } from 'path'

const FEHLT = new Set(['ENOENT', 'ENOTDIR', 'ENAMETOOLONG'])

function liegtIn(ordner: string, ziel: string): boolean {
  const rel = relative(ordner, ziel)
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}

export async function dateiInOrdner(ordner: string, relativerPfad: string): Promise<string | null> {
  if (relativerPfad.includes('\0') || relativerPfad.includes('\\')) return null
  const ziel = resolve(ordner, relativerPfad)
  if (!liegtIn(resolve(ordner), ziel)) return null
  try {
    const [echterOrdner, echtesZiel] = await Promise.all([realpath(ordner), realpath(ziel)])
    return liegtIn(echterOrdner, echtesZiel) ? echtesZiel : null
  } catch (error) {
    if (FEHLT.has((error as NodeJS.ErrnoException).code ?? '')) return null
    throw error
  }
}
