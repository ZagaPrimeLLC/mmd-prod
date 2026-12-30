import Link from 'next/link';
import { ExternalLink, FileText, FolderOpen, Plus, Search } from 'lucide-react';
import PageHeader from '@/components/crm/PageHeader';
import { Card, CardHead, Empty, Notice, Pill } from '@/components/crm/ui';
import { getSession } from '@/lib/crm/session';
import { canWrite } from '@/lib/crm/nav';
import { dayLabel, officeDay } from '@/lib/crm/cds';
import { DOC_KINDS, reviewState, type Doc } from '@/lib/crm/documents';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Documents' };

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ q?: string; away?: string }> }) {
  const sp = await searchParams;
  const { supabase, role } = await getSession();
  const writes = canWrite(role);
  const { data, error } = await supabase.from('library_documents').select('*').order('title');
  const today = officeDay();
  const q = (sp.q ?? '').trim().toLowerCase().slice(0, 80);
  const away = sp.away === '1';
  const docs = ((data ?? []) as Doc[])
    .filter((d) => Boolean(d.archived_at) === away)
    .filter((d) => !q || `${d.title} ${d.body ?? ''} ${d.file_name ?? ''}`.toLowerCase().includes(q));

  return (
    <>
      <PageHeader
        title={away ? 'Documents put away' : 'Documents'}
        lead="MMD’s policies, procedures and blank forms in one place, with the earlier versions kept."
        actions={writes ? (
          <Link href="/dashboard/documents/new" className="inline-flex items-center gap-2 rounded-lg bg-navy px-4 py-2.5 text-sm font-bold text-white hover:bg-navy-dark"><Plus className="h-4 w-4" /> Add a document</Link>
        ) : undefined}
      />
      <div className="space-y-6 p-5 sm:p-8">
        {error && <Notice tone="warn">The library could not be loaded: {error.message}</Notice>}
        <form className="flex max-w-xl gap-2" role="search">
          {away && <input type="hidden" name="away" value="1" />}
          <label htmlFor="q" className="sr-only">Search the library</label>
          <input id="q" name="q" defaultValue={sp.q ?? ''} placeholder="Search titles and steps" className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm" />
          <button className="inline-flex items-center gap-2 rounded-lg bg-white px-4 text-sm font-semibold text-navy ring-1 ring-slate-300"><Search className="h-4 w-4" /> Search</button>
        </form>
        {docs.length === 0 && <Card><div className="p-5"><Empty>{q ? 'Nothing matches that.' : away ? 'Nothing has been put away.' : 'Nothing here yet.'}</Empty></div></Card>}
        {DOC_KINDS.map((k) => {
          const list = docs.filter((d) => d.kind === k.key);
          if (list.length === 0) return null;
          return (
            <Card key={k.key}>
              <CardHead title={k.label} sub={`${list.length} ${list.length === 1 ? 'document' : 'documents'}`} icon={FolderOpen} />
              <ul className="divide-y divide-slate-100">
                {list.map((d) => {
                  const state = reviewState(d, today);
                  return (
                    <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3.5">
                      <div className="min-w-0">
                        <Link href={`/dashboard/documents/${d.id}`} className="text-sm font-semibold text-navy-deep underline decoration-slate-300 underline-offset-2 hover:decoration-navy">{d.title}</Link>
                        <p className="mt-0.5 text-xs text-slate-600">Updated {dayLabel(officeDay(d.updated_at))}</p>
                      </div>
                      <div className="flex items-center gap-4 text-xs font-semibold text-navy">
                        {(state === 'late' || state === 'soon') && <Pill tone={state === 'late' ? 'bg-red-100 text-red-800 ring-red-200' : 'bg-amber-100 text-amber-900 ring-amber-200'}>{state === 'late' ? 'Review was due' : 'Review by'} {dayLabel(d.review_on)}</Pill>}
                        {d.file_path && <a href={`/api/documents/${d.id}`} className="inline-flex items-center gap-1.5 underline"><FileText className="h-3.5 w-3.5" /> Open file</a>}
                        {d.link && <a href={d.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 underline"><ExternalLink className="h-3.5 w-3.5" /> Open link</a>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          );
        })}
        {writes && <Link href={away ? '/dashboard/documents' : '/dashboard/documents?away=1'} className="text-xs font-semibold text-navy underline">{away ? 'Back to the library' : 'See what was put away'}</Link>}
      </div>
    </>
  );
}
