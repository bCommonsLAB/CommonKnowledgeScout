/** Initialen aus dem Namen; ohne Namen ein Fragezeichen, nie etwas aus der Adresse. */
export function initialen(name: string | null): string {
  const teile = (name ?? '').split(/\s+/).filter(Boolean)
  if (teile.length === 0) return '?'
  const erste = (teil: string) => [...teil][0]
  return (teile.length === 1 ? erste(teile[0]) : erste(teile[0]) + erste(teile[teile.length - 1])).toLocaleUpperCase()
}
