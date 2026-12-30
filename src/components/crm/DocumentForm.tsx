'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { archiveDocument, saveDocument } from '@/app/(dashboard)/dashboard/documents/actions';
import { createClient } from '@/lib/supabase/client';
import { DOC_BUCKET, DOC_KINDS, DOC_MAX, DOC_TYPES, type Doc } from '@/lib/crm/documents';
import { FIELD, LABEL, PRIMARY, SECONDARY, Saved } from '@/components/crm/form';

const TEST_COPY = process.env.NEXT_PUBLIC_MMD_TEST_COPY === '1';

export default function DocumentForm({ doc }: { doc: Doc | null }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const router = useRouter();

  async function upload(f: File): Promise<string> {
    const type = f.name.split('.').pop()?.toLowerCase() ?? '';
    if (!DOC_TYPES.includes(type)) throw new Error('Choose a PDF, Word, Excel, PowerPoint or picture file.');
    if (f.size > DOC_MAX) throw new Error('That file is larger than 20 MB.');
    const path = `library/${crypto.randomUUID()}.${type}`;
    const { error } = await createClient().storage.from(DOC_BUCKET).upload(path, f, { upsert: false, contentType: f.type || undefined });
    if (error) throw new Error('The file could not be uploaded. Try again.');
    return path;
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        fd.delete('file');
        setResult(null);
        start(async () => {
          try {
            if (file) { fd.set('file_path', await upload(file)); fd.set('file_name', file.name); }
          } catch (err) {
            setResult({ ok: false, text: (err as Error).message });
            return;
          }
          const r = await saveDocument(doc?.id ?? null, fd);
          if (!r.ok) setResult({ ok: false, text: r.error });
          else if (!doc) router.push(`/dashboard/documents/${r.id}`);
          else { setFile(null); setResult({ ok: true, text: 'Saved' }); }
        });
      }}
      className="space-y-4 p-5"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="d-title" className={LABEL}>Title</label>
          <input id="d-title" name="title" required maxLength={160} defaultValue={doc?.title} className={FIELD} />
        </div>
        <div>
          <label htmlFor="d-kind" className={LABEL}>Kind</label>
          <select id="d-kind" name="kind" defaultValue={doc?.kind ?? 'procedure'} className={FIELD}>
            {DOC_KINDS.map((k) => <option key={k.key} value={k.key}>{k.one}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="d-review" className={LABEL}>Look at it again on (optional)</label>
          <input id="d-review" name="review_on" type="date" defaultValue={doc?.review_on ?? ''} className={FIELD} />
        </div>
      </div>
      <div>
        <label htmlFor="d-body" className={LABEL}>Steps or text (optional)</label>
        <textarea id="d-body" name="body" rows={8} maxLength={20000} defaultValue={doc?.body ?? ''} placeholder={'1. First step\n2. Second step'} className={FIELD} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="d-file" className={LABEL}>{doc?.file_name ? `Replace ${doc.file_name}` : 'File (optional)'}</label>
          {doc?.file_path && <><input type="hidden" name="file_path" value={doc.file_path} /><input type="hidden" name="file_name" value={doc.file_name ?? ''} /></>}
          <input id="d-file" name="file" type="file" disabled={TEST_COPY} accept={DOC_TYPES.map((t) => `.${t}`).join(',')} onChange={(e) => setFile(e.target.files?.[0] ?? null)} className={FIELD} />
          <p className="mt-1.5 text-xs text-slate-600">{TEST_COPY ? 'Files cannot be added on the test copy. Use steps or a link to try it.' : 'Up to 20 MB. The old file is kept as an earlier version.'}</p>
        </div>
        <div>
          <label htmlFor="d-link" className={LABEL}>Or a link (optional)</label>
          <input id="d-link" name="link" type="url" maxLength={1000} defaultValue={doc?.link ?? ''} placeholder="https://" className={FIELD} />
          <p className="mt-1.5 text-xs text-slate-600">For something that lives in OneDrive or on a state site.</p>
        </div>
      </div>
      <p className="text-xs text-slate-600">MMD’s own documents only. Client and staff files do not belong here.</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={PRIMARY}>{pending && <Loader2 className="h-4 w-4 animate-spin" />}{doc ? 'Save' : 'Add to the library'}</button>
        {doc && (
          <button type="button" disabled={pending} className={SECONDARY}
            onClick={() => start(async () => { const r = await archiveDocument(doc.id, !doc.archived_at); setResult(r.ok ? { ok: true, text: doc.archived_at ? 'Back in the library' : 'Put away' } : { ok: false, text: r.error }); })}>
            {doc.archived_at ? 'Put back in the library' : 'Put away'}
          </button>
        )}
        <Saved result={result} />
      </div>
    </form>
  );
}
