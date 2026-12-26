const NICHT_DA = new Set(['NOT_FOUND', 'FILE_NOT_FOUND', 'ENOENT'])

/** Nur die eindeutigen Antworten der Provider; Meldungstexte zaehlen nicht. */
export function istNichtGefunden(error: unknown): boolean {
  const { code, status } = (error ?? {}) as { code?: unknown; status?: unknown }
  return status === 404 || (typeof code === 'string' && NICHT_DA.has(code))
}
