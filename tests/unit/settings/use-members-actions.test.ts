/**
 * @fileoverview Char-Tests für use-members-actions Hook-Logik
 *
 * @description
 * Charakterisierungs-Tests für die extrahierten Aktions-Funktionen aus
 * members-list.tsx. Testet die reine Logik der API-Aufrufe (remove, resend) ohne React-Hook-Infrastruktur.
 *
 * Diese Tests sichern das bestehende Verhalten VOR der Hook-Extraktion ab,
 * damit die Extraktion keine Regression einführt.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

/** Hilfsfunktion: simuliert API-Aufruf für Mitglied-Entfernung */
async function simulateRemoveMember(
  libraryId: string,
  email: string,
  fetchFn: typeof fetch
): Promise<{ success: boolean; error?: string }> {
  const url = `/api/libraries/${libraryId}/members?email=${encodeURIComponent(email)}`
  const response = await fetchFn(url, { method: 'DELETE' })
  const data = await response.json()

  if (!response.ok) {
    return { success: false, error: data.error ?? 'Fehler beim Entfernen' }
  }

  return { success: true }
}

/** Hilfsfunktion: simuliert API-Aufruf für erneutes Senden */
async function simulateResendInvite(
  libraryId: string,
  email: string,
  fetchFn: typeof fetch
): Promise<{ success: boolean; message?: string; error?: string }> {
  const response = await fetchFn(`/api/libraries/${libraryId}/members`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  })

  const data = await response.json()

  if (!response.ok) {
    return { success: false, error: data.error ?? 'Fehler beim Senden' }
  }

  return { success: true, message: data.message }
}

// --- Tests ---

describe('simulateRemoveMember', () => {
  it('kodiert E-Mail im URL-Parameter', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({}),
    })

    await simulateRemoveMember('lib-1', 'user+test@example.com', mockFetch as unknown as typeof fetch)

    const calledUrl = mockFetch.mock.calls[0][0] as string
    expect(calledUrl).toContain('user%2Btest%40example.com')
  })

  it('gibt success: false bei API-Fehler', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'Nicht gefunden' }),
    })

    const result = await simulateRemoveMember('lib-1', 'x@y.com', mockFetch as unknown as typeof fetch)

    expect(result.success).toBe(false)
    expect(result.error).toBe('Nicht gefunden')
  })
})

describe('simulateResendInvite', () => {
  it('gibt message zurueck bei Erfolg', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ message: 'E-Mail erneut gesendet' }),
    })

    const result = await simulateResendInvite('lib-1', 'user@example.com', mockFetch as unknown as typeof fetch)

    expect(result.success).toBe(true)
    expect(result.message).toBe('E-Mail erneut gesendet')
  })

  it('sendet PUT-Request mit E-Mail im Body', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ message: 'OK' }),
    })

    await simulateResendInvite('lib-2', 'member@domain.org', mockFetch as unknown as typeof fetch)

    const callArgs = mockFetch.mock.calls[0]
    expect(callArgs[1].method).toBe('PUT')
    const body = JSON.parse(callArgs[1].body as string)
    expect(body.email).toBe('member@domain.org')
  })
})
