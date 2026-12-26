/**
 * @fileoverview Pfad eines OneDrive-Elements relativ zum Library-Ordner.
 *
 * Graph nennt den Pfad ab der Laufwerkswurzel (`/drive/root:/Ablage/Lib/sub`),
 * teils prozentkodiert. Der Teil vor dem Library-Ordner wird nie herausgegeben.
 *
 * @module storage/onedrive
 */

function dekodiert(pfad: string): string {
  try {
    return decodeURIComponent(pfad)
  } catch (error) {
    // Ein Name mit freiem Prozentzeichen („100 %") ist nicht kodiert: Er gilt, wie er dasteht.
    if (error instanceof URIError) return pfad
    throw error
  }
}

const ohneRand = (pfad: string): string => pfad.replace(/^\/+|\/+$/g, '')

/**
 * @param elternPfad `parentReference.path` laut Graph
 * @param basePath eingetragener Library-Ordner ('' = ganzes Laufwerk)
 * @returns Pfad mit fuehrendem `/`, oder `null`, wenn er nicht im eingetragenen Ordner beginnt
 */
export function relativerPfad(elternPfad: string, name: string, basePath: string): string | null {
  const eltern = ohneRand(elternPfad.replace(/^.*?root:/, ''))
  const basis = ohneRand(basePath)
  if (basis === '') return `/${ohneRand(`${eltern}/${name}`)}`
  for (const lesart of [eltern, dekodiert(eltern)]) {
    const gleich = (a: string, b: string) => a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase()
    // OneDrive unterscheidet Gross-/Kleinschreibung nicht. Verglichen wird Ordner fuer Ordner:
    // „Lib-alt" beginnt nicht mit dem Ordner „Lib".
    const teile = lesart.split('/')
    const basisTeile = basis.split('/')
    if (basisTeile.every((teil, i) => teile[i] !== undefined && gleich(teile[i], teil))) {
      return `/${[...teile.slice(basisTeile.length), name].join('/')}`
    }
  }
  return null
}
