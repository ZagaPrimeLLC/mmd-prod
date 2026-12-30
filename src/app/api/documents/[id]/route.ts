import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { DOC_BUCKET } from '@/lib/crm/documents';

export const dynamic = 'force-dynamic';

/** Opens a library file, or an earlier version of it, through a link that lasts a minute. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const gone = () => new NextResponse('That file could not be opened.', { status: 404 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return gone();
  const supabase = await createClient();
  // Row level security decides who gets a row back.
  const table = req.nextUrl.searchParams.get('v') === '1' ? 'document_versions' : 'library_documents';
  const { data } = await supabase.from(table).select('file_path, file_name').eq('id', id).maybeSingle();
  if (!data?.file_path) return gone();
  const { data: signed } = await supabase.storage.from(DOC_BUCKET).createSignedUrl(data.file_path, 60, { download: data.file_name ?? true });
  if (!signed) return gone();
  return NextResponse.redirect(signed.signedUrl, { headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}
