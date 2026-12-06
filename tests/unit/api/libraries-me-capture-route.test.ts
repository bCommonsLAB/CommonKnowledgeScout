/**
 * Tests fuer `GET /api/libraries/[id]/me/capture` (ADR-0004 E2):
 * Server-Wahrheit fuer den „Inhalte erfassen"-Button. Clerk + resolveCaptureRole
 * sind gemockt; geprueft werden Auth-Gates und das canCapture-Mapping.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  currentUser: vi.fn(),
  getPreferredUserEmail: vi.fn(),
  resolveCaptureRole: vi.fn(),
  seedStandardCaptureFlowForLibrary: vi.fn(),
}));

vi.mock('@/lib/auth/server', () => ({ auth: h.auth, currentUser: h.currentUser }));
vi.mock('@/lib/auth/user-email', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/auth/user-email')>()),
  getPreferredUserEmail: h.getPreferredUserEmail,
}));
vi.mock('@/lib/submissions/capture-access', () => ({ resolveCaptureRole: h.resolveCaptureRole }));
// W-A Stufe 1: Die Route seedet bei Erfass-Recht den Standard-Ablauf — ohne
// Mock lief hier der ECHTE Seed gegen MongoDB und hing bis zum Test-Timeout.
vi.mock('@/lib/creation/flow-seed-server', () => ({
  seedStandardCaptureFlowForLibrary: h.seedStandardCaptureFlowForLibrary,
}));

import { GET } from '@/app/api/libraries/[id]/me/capture/route';

function req(): Request {
  return new Request('http://localhost/api/libraries/lib-1/me/capture');
}
const params = Promise.resolve({ id: 'lib-1' });

beforeEach(() => {
  vi.resetAllMocks();
});

describe('GET /api/libraries/[id]/me/capture', () => {
  it('401 ohne Auth', async () => {
    h.auth.mockResolvedValue({ userId: null });
    expect((await GET(req(), { params })).status).toBe(401);
  });

  it('400 ohne User-Email', async () => {
    h.auth.mockResolvedValue({ userId: 'user-1' });
    h.currentUser.mockResolvedValue({});
    h.getPreferredUserEmail.mockReturnValue('');
    expect((await GET(req(), { params })).status).toBe(400);
  });

  it('canCapture=true mit Rolle, wenn erfass-berechtigt (Seed idempotent angestossen)', async () => {
    h.auth.mockResolvedValue({ userId: 'user-1' });
    h.currentUser.mockResolvedValue({});
    h.getPreferredUserEmail.mockReturnValue('u@example.com');
    h.resolveCaptureRole.mockResolvedValue('contributor');
    h.seedStandardCaptureFlowForLibrary.mockResolvedValue(undefined);
    const res = await GET(req(), { params });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ canCapture: true, role: 'contributor' });
    expect(h.resolveCaptureRole).toHaveBeenCalledWith('u@example.com', 'lib-1');
    expect(h.seedStandardCaptureFlowForLibrary).toHaveBeenCalledWith('lib-1', 'u@example.com');
  });

  it('Seed-Fehler blockiert die Berechtigungs-Antwort nicht', async () => {
    h.auth.mockResolvedValue({ userId: 'user-1' });
    h.currentUser.mockResolvedValue({});
    h.getPreferredUserEmail.mockReturnValue('u@example.com');
    h.resolveCaptureRole.mockResolvedValue('owner');
    h.seedStandardCaptureFlowForLibrary.mockRejectedValue(new Error('Mongo down'));
    const res = await GET(req(), { params });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ canCapture: true, role: 'owner' });
  });

  it('canCapture=false ohne Recht (kein stiller Fallback auf erlaubt)', async () => {
    h.auth.mockResolvedValue({ userId: 'user-1' });
    h.currentUser.mockResolvedValue({});
    h.getPreferredUserEmail.mockReturnValue('u@example.com');
    h.resolveCaptureRole.mockResolvedValue(null);
    const res = await GET(req(), { params });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ canCapture: false, role: null });
    // Ohne Erfass-Recht wird auch nichts geseedet.
    expect(h.seedStandardCaptureFlowForLibrary).not.toHaveBeenCalled();
  });
});
