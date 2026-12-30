'use client';

import { useState } from 'react';
import { Check, Copy, Mail, MessageSquare, X } from 'lucide-react';
import { logContact, type Result } from '@/app/(dashboard)/dashboard/follow-ups/actions';
import { PUBLIC_SITE, mailLink, replies, textLink } from '@/lib/crm/replies';
import { site } from '@/lib/site';
import { FIELD, LABEL } from '@/components/crm/form';

const LINK = 'inline-flex items-center gap-1.5 rounded-lg bg-navy px-3 py-1.5 text-xs font-bold text-white hover:bg-navy-dark';

/** A ready answer that opens in their own mail or messages. Nothing is sent from the CRM. */
export default function ReplyBox({
  id, name, email, phone, careers, disabled, run, close,
}: {
  id: string; name: string; email: string | null; phone: string | null; careers: boolean; disabled: boolean;
  run: (fn: () => Promise<Result>) => void; close: () => void;
}) {
  const list = replies(name, site.phone, PUBLIC_SITE, careers);
  const [reply, setReply] = useState(list[0]);
  const [opened, setOpened] = useState<'email' | 'text' | null>(null);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(reply.body); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setCopied(false); }
    setOpened('email');
  };

  return (
    <div className="mt-3 space-y-3 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
      <div className="flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <label htmlFor={`ra-${id}`} className={LABEL}>Start from</label>
          <select id={`ra-${id}`} value={reply.key} onChange={(e) => setReply(list.find((r) => r.key === e.target.value) ?? list[0])} className={FIELD}>
            {list.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
          </select>
        </div>
        <button type="button" onClick={close} aria-label="Close the answer" className="rounded-lg p-2.5 text-slate-500 hover:bg-slate-200"><X className="h-4 w-4" /></button>
      </div>
      <div>
        <label htmlFor={`rb-${id}`} className={LABEL}>Your answer</label>
        <textarea id={`rb-${id}`} rows={8} value={reply.body} onChange={(e) => setReply({ ...reply, body: e.target.value })} className={FIELD} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {email && <a href={mailLink(email, reply)} onClick={() => setOpened('email')} className={LINK}><Mail className="h-3.5 w-3.5" /> Open in my email</a>}
        {phone && <a href={textLink(phone, reply.body)} onClick={() => setOpened('text')} className={LINK}><MessageSquare className="h-3.5 w-3.5" /> Open as a text</a>}
        <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />} {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      {opened ? (
        <p className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
          Once you have sent it, note it here.
          <button type="button" disabled={disabled} onClick={() => { run(() => logContact('inquiry', id, opened, 'left_message')); close(); }}
            className="rounded-lg border border-navy px-3 py-1.5 text-xs font-bold text-navy disabled:opacity-60">I sent it</button>
        </p>
      ) : (
        <p className="text-xs text-slate-600">It goes from your own mail or phone. Nothing is sent from here.</p>
      )}
    </div>
  );
}
