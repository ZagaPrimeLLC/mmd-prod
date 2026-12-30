import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ExternalLink, FileText } from 'lucide-react';
import PageHeader from '@/components/crm/PageHeader';
import DocumentForm from '@/components/crm/DocumentForm';
import { Card, CardHead, Notice } from '@/components/crm/ui';
import { getSession } from '@/lib/crm/session';
import { canWrite } from '@/lib/crm/nav';
import { dayLabel, officeDay } from '@/lib/crm/cds';
import { DOC_KINDS, type Doc } from '@/lib/crm/documents';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Document' };

type Version = Pick<Doc, 'id' | 'body' | 'link' | 'file_path' | 'file_name'> & { from_at: string; until_at: string };
const OPEN = 'inline-flex items-center gap-2 text-sm font-semibold text-navy underline underline-offset-2';

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, role } = await getSession();
  const [{ data }, { data: old }] = await Promise.all([
    supabase.from('library_documents').select('*').eq('id', id).maybeSingle(),
    supabase.from('document_versions').select('*').eq('document_id', id).order('until_at', { ascending: false }).limit(50),
  ]);
  if (!data) notFound();
  const doc = data as Doc;
  const versions = (old ?? []) as Version[];

  return (
    <>
      <PageHeader title={doc.title} lead={`${DOC_KINDS.find((k) => k.key === doc.kind)?.one ?? 'Document'}. Updated ${dayLabel(officeDay(doc.updated_at))}.`} />
      <div className="max-w-3xl space-y-6 p-5 sm:p-8">
        <Link href="/dashboard/documents" className="text-xs font-semibold text-navy underline">Back to the library</Link>
        {doc.archived_at && <Notice>This one was put away and is not in the library list.</Notice>}
        <Card>
          <div className="space-y-4 p-5">
            {doc.body && <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800">{doc.body}</div>}
            {doc.file_path && <p><a href={`/api/documents/${doc.id}`} className={OPEN}><FileText className="h-4 w-4" /> Open {doc.file_name}</a></p>}
            {doc.link && <p><a href={doc.link} target="_blank" rel="noreferrer" className={OPEN}><ExternalLink className="h-4 w-4" /> Open the link</a></p>}
          </div>
        </Card>
        {canWrite(role) && <Card><CardHead title="Change it" sub="The version before is kept below" /><DocumentForm doc={doc} /></Card>}
        {versions.length > 0 && (
          <Card>
            <CardHead title="Earlier versions" />
            <ul className="divide-y divide-slate-100">
              {versions.map((v) => (
                <li key={v.id} className="px-5 py-3.5 text-sm">
                  <details>
                    <summary className="cursor-pointer font-medium text-navy-deep">In use {dayLabel(officeDay(v.from_at))} to {dayLabel(officeDay(v.until_at))}</summary>
                    <div className="mt-3 space-y-3">
                      {v.body && <div className="whitespace-pre-wrap break-words text-slate-700">{v.body}</div>}
                      {v.file_path && <p><a href={`/api/documents/${v.id}?v=1`} className={OPEN}><FileText className="h-4 w-4" /> Open {v.file_name}</a></p>}
                      {v.link && <p><a href={v.link} target="_blank" rel="noreferrer" className={OPEN}><ExternalLink className="h-4 w-4" /> Open the link</a></p>}
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </>
  );
}
