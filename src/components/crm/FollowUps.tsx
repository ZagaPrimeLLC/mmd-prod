'use client';

import { useState, useTransition } from 'react';
import { Check, Copy, Loader2, Mail, MessageSquare, Phone } from 'lucide-react';
import { closeNoAnswer, logContact, setApplicantStage, setFollowUp, type Result } from '@/app/(dashboard)/dashboard/follow-ups/actions';
import { setInquiryStatus } from '@/app/(dashboard)/dashboard/inbox/actions';
import { STAGES } from '@/lib/pipeline';
import { REQUEST_LABEL } from '@/lib/crm/sources';
import { dayLabel } from '@/lib/crm/cds';
import {
  HOW, OUTCOMES, TRIES, followGroup, followMessage, lastTouch, stageLabel, type FollowGroup, type FollowUp, type How, type Outcome,
} from '@/lib/crm/follow-ups';
import { Card, CardHead, Empty, Pill } from '@/components/crm/ui';
import { FIELD, LABEL, PRIMARY, SECONDARY } from '@/components/crm/form';

const GROUPS: { key: FollowGroup; title: string; sub: string }[] = [
  { key: 'late',  title: 'Late', sub: 'The date has passed' },
  { key: 'today', title: 'Today', sub: 'Get back to them today' },
  { key: 'next',  title: 'Coming up', sub: 'Soonest first' },
  { key: 'none',  title: 'No date', sub: 'Still open, with nothing planned. Pick a date or close them' },
];
const REQUEST_STATUSES = ['new', 'contacted', 'qualified', 'converted', 'closed'];
const LINK = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50';

type Say = { ok: boolean; text: string };

function Row({ f, canWrite, today, office, say }: { f: FollowUp; canWrite: boolean; today: string; office: string; say: (s: Say | null) => void }) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [how, setHow] = useState<How>('call');
  const group = followGroup(f, today);
  const run = (fn: () => Promise<Result | { ok: true; note?: string }>) => {
    say(null);
    start(async () => {
      const r = await fn();
      say(r.ok ? { ok: true, text: `${f.name}: ${r.note ?? 'Saved.'}` } : { ok: false, text: `${f.name}: ${r.error}` });
    });
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(followMessage(f.about, f.name, office)); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { say({ ok: false, text: 'The message could not be copied.' }); }
  };

  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-navy-deep">
            {f.name}
            <Pill>{f.about === 'application' ? stageLabel(f.stage) : REQUEST_LABEL[f.stage] ?? f.stage}</Pill>
          </p>
          <p className="mt-1 text-xs text-slate-600">{f.what}. {lastTouch(f, today)}.</p>
        </div>
        {f.follow_up_on && (
          <Pill tone={group === 'late' ? 'bg-red-100 text-red-800 ring-red-200' : group === 'today' ? 'bg-amber-100 text-amber-900 ring-amber-200' : ''}>
            {group === 'today' ? 'Today' : dayLabel(f.follow_up_on)}
          </Pill>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {f.phone && <a href={`tel:${f.phone}`} className={LINK} onClick={() => { setHow('call'); setOpen(true); }}><Phone className="h-3.5 w-3.5" /> Call</a>}
        {f.phone && <a href={`sms:${f.phone}`} className={LINK} onClick={() => { setHow('text'); setOpen(true); }}><MessageSquare className="h-3.5 w-3.5" /> Text</a>}
        {f.email && <a href={`mailto:${f.email}`} className={LINK} onClick={() => { setHow('email'); setOpen(true); }}><Mail className="h-3.5 w-3.5" /> Email</a>}
        <button type="button" onClick={copy} className={LINK}>
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />} {copied ? 'Copied' : 'Copy a message'}
        </button>
        {canWrite && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={SECONDARY}>{open ? 'Hide' : 'Note what happened'}</button>}
        {pending && <Loader2 className="h-4 w-4 animate-spin text-slate-500" />}
      </div>
      {canWrite && f.attempts >= TRIES && (
        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-700">
          {f.attempts} tries so far. If nobody answers, you can close it.
          <button type="button" disabled={pending} onClick={() => run(() => closeNoAnswer(f.about, f.id))} className="font-semibold text-navy underline">Close, no answer</button>
        </p>
      )}
      {canWrite && open && (
        <div className="mt-4 grid gap-4 rounded-lg bg-slate-50 p-4 lg:grid-cols-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const outcome = String(new FormData(e.currentTarget).get('outcome')) as Outcome;
              run(() => logContact(f.about, f.id, how, outcome));
            }}
            className="space-y-3"
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor={`how-${f.id}`} className={LABEL}>How</label>
                <select id={`how-${f.id}`} value={how} onChange={(e) => setHow(e.target.value as How)} className={FIELD}>
                  {HOW.map((h) => <option key={h.key} value={h.key}>{h.label}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor={`out-${f.id}`} className={LABEL}>What happened</label>
                <select id={`out-${f.id}`} name="outcome" defaultValue="reached" className={FIELD}>
                  {OUTCOMES.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                </select>
              </div>
            </div>
            <button type="submit" disabled={pending} className={PRIMARY}>Note it</button>
          </form>
          <div>
            <label htmlFor={`st-${f.id}`} className={LABEL}>{f.about === 'application' ? 'Move to' : 'Status'}</label>
            <select
              id={`st-${f.id}`} value={f.stage} disabled={pending} className={FIELD}
              onChange={(e) => { const v = e.target.value; run(() => (f.about === 'application' ? setApplicantStage(f.id, v) : setInquiryStatus(f.id, v))); }}
            >
              {f.about === 'application'
                ? STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)
                : REQUEST_STATUSES.map((s) => <option key={s} value={s}>{REQUEST_LABEL[s]}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor={`fu-${f.id}`} className={LABEL}>Follow up on</label>
            <input
              key={f.follow_up_on ?? ''} id={`fu-${f.id}`} type="date" min={today} defaultValue={f.follow_up_on ?? ''} disabled={pending} className={FIELD}
              onBlur={(e) => { if (e.target.value !== (f.follow_up_on ?? '')) { const v = e.target.value; run(() => setFollowUp(f.about, f.id, v)); } }}
            />
          </div>
        </div>
      )}
    </li>
  );
}

export default function FollowUps({ rows, canWrite, today, office }: { rows: FollowUp[]; canWrite: boolean; today: string; office: string }) {
  const [show, setShow] = useState<'all' | 'application' | 'inquiry'>('all');
  // Up here, because a saved change can move the person to another list.
  const [said, say] = useState<Say | null>(null);
  const seen = rows.filter((r) => show === 'all' || r.about === show);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
        {([['all', 'Everyone'], ['inquiry', 'Requests'], ['application', 'Applicants']] as const).map(([k, label]) => (
          <button
            key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${show === k ? 'bg-navy text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <p role="status" className={said ? `sticky top-16 z-10 rounded-lg px-4 py-3 text-sm ring-1 lg:top-3 ${said.ok ? 'bg-emerald-50 text-emerald-900 ring-emerald-200' : 'bg-red-50 text-red-800 ring-red-200'}` : 'sr-only'}>{said?.text}</p>
      {seen.length === 0 && <Card><div className="p-5"><Empty>Nobody is waiting for a follow up.</Empty></div></Card>}
      {GROUPS.map((g) => {
        const list = seen.filter((r) => followGroup(r, today) === g.key);
        if (list.length === 0) return null;
        return (
          <Card key={g.key}>
            <CardHead title={g.title} sub={`${g.sub}. ${list.length} ${list.length === 1 ? 'person' : 'people'}`} />
            <ul className="divide-y divide-slate-100">
              {list.map((f) => <Row key={f.id} f={f} canWrite={canWrite} today={today} office={office} say={say} />)}
            </ul>
          </Card>
        );
      })}
    </div>
  );
}
