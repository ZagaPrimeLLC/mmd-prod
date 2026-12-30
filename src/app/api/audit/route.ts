import { NextResponse, type NextRequest } from 'next/server';
import { getSession } from '@/lib/crm/session';
import { officeDay } from '@/lib/crm/cds';
import { csvCell } from '@/lib/crm/audit';
import { loadAudit } from '@/lib/crm/audit-data';

export const dynamic = 'force-dynamic';

/** The audit pack as a spreadsheet. */
export async function GET(req: NextRequest) {
  const { supabase, role } = await getSession();
  if (role === null || role === 'viewer') return new NextResponse('Not found', { status: 404 });
  const { list, error } = await loadAudit(supabase, req.nextUrl.searchParams.get('left') === '1');
  if (error) return new NextResponse('The list could not be loaded.', { status: 500 });
  const rows = [['Name', 'Job title', 'Part', 'Item', 'On record', 'Missing']];
  for (const { person, lines } of list) for (const l of lines) rows.push([person.full_name, person.job_title, l.part, l.item, l.says, l.gap ? 'Yes' : '']);
  return new NextResponse(`\uFEFF${rows.map((r) => r.map((v) => csvCell(v ?? '')).join(',')).join('\r\n')}`, {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="mmd-staff-audit-${officeDay()}.csv"`, 'Cache-Control': 'no-store' },
  });
}
