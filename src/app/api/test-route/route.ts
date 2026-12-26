import { NextRequest, NextResponse } from 'next/server';
import { pruefeKsAdmin } from '@/lib/admin/require-ks-admin';

/** Antwort-Probe, nur fuer den Betreiber (`KS_ADMIN_EMAIL`). */
export async function GET(request: NextRequest) {
  const admin = await pruefeKsAdmin();
  if (!admin.ok) return admin.antwort;
  console.log('🚀 TEST-ROUTE: GET request received');
  console.warn('🚀 TEST-ROUTE: GET request received (warn)');
  console.error('🚀 TEST-ROUTE: GET request received (error)');
  
  return NextResponse.json({
    message: 'Test route is working!',
    timestamp: new Date().toISOString(),
    url: request.url,
    method: request.method
  });
}

export async function POST(request: NextRequest) {
  const admin = await pruefeKsAdmin();
  if (!admin.ok) return admin.antwort;
  console.log('🚀 TEST-ROUTE: POST request received');
  
  const body = await request.json().catch(() => null);
  
  return NextResponse.json({
    message: 'POST received',
    body,
    timestamp: new Date().toISOString()
  });
} 