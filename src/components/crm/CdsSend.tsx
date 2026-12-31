'use client';

import { useState, useTransition } from 'react';
import { ArrowLeft, Check, Copy, Eye, Loader2, Send } from 'lucide-react';
import { quickCds } from '@/app/(dashboard)/dashboard/people/actions';
import { saveCdsAddress, sendCds } from '@/app/(dashboard)/dashboard/cds/actions';
import { MAX_PEOPLE, cdsMail, isCode, isEmail, isUserId, lookAgain, outsideCds, type MailKind } from '@/lib/crm/cds-mail';
import type { Sender } from '@/lib/crm/cds-deliver';
import { FIELD, LABEL, PRIMARY, SECONDARY } from '@/components/crm/form';

type Person = { id: string; name: string };
type Typed = { userId: string; code: string; off?: boolean };
type Said = { ok: boolean; text: string } | null;

/**
 * Stays on the page after a send, so the answer is still there once the people
 * have moved off the due list.
 */
export default function CdsSend({ toRequest, toRemove, address, from, signedBy }: {
  toRequest: Person[]; toRemove: Person[]; address: string; from: Sender; signedBy: string;
}) {
  const [said, setSaid] = useState<Said>(null);
  return (
    <div className="space-y-4 p-5">
      <p role="status" className={said ? `rounded-lg px-4 py-3 text-sm font-semibold ${said.ok ? 'bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200' : 'bg-red-50 text-red-900 ring-1 ring-red-200'}` : 'sr-only'}>{said?.text}</p>
      {!from.ready && (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          Sending is not switched on. {from.why} Until then, fill in the email here, copy it and send it from your own mail.
        </p>
      )}
      {toRequest.length > 0 && <Compose key={`q${toRequest.map((p) => p.id)}`} kind="request" people={toRequest} {...{ address, from, signedBy, setSaid }} />}
      {toRemove.length > 0 && <Compose key={`r${toRemove.map((p) => p.id)}`} kind="removal" people={toRemove} {...{ address, from, signedBy, setSaid }} />}
      {toRequest.length + toRemove.length === 0 && <p className="text-sm text-slate-600">Nobody is waiting for an email. Press Has a login beside someone, and they show up here.</p>}
    </div>
  );
}

function Compose({ kind, people, address, from, signedBy, setSaid }: {
  kind: MailKind; people: Person[]; address: string; from: Sender; signedBy: string; setSaid: (s: Said) => void;
}) {
  // One id for one email. The server refuses to send the same id twice.
  const [id, setId] = useState(() => crypto.randomUUID());
  const [to, setTo] = useState(address);
  const [name, setName] = useState(signedBy);
  const [typed, setTyped] = useState<Record<string, Typed>>({});
  const [reading, setReading] = useState(false);
  const [over, setOver] = useState(false);
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const of = (p: Person): Typed => typed[p.id] ?? { userId: '', code: '' };
  const type = (p: Person, change: Partial<Typed>) => { setNote(null); setTyped((t) => ({ ...t, [p.id]: { ...of(p), ...change } })); };
  const chosen = people.filter((p) => !of(p).off);
  const missing = chosen.filter((p) => !isUserId(of(p).userId) || !isCode(of(p).code));
  const problem = !isEmail(to.trim()) ? 'Check the address it goes to.'
    : !name.trim() ? 'Enter the name it is signed with.'
    : chosen.length === 0 ? 'Choose at least one person.'
    : chosen.length > MAX_PEOPLE ? `Send at most ${MAX_PEOPLE} people in one email.`
    : missing.length > 0 ? `Still needed: UserID and four digit code for ${missing.map((p) => p.name).join(', ')}.` : null;
  const mail = cdsMail(kind, chosen.map((p) => ({ name: p.name, ...of(p) })), name.trim());
  const title = kind === 'request' ? 'Ask for secondary access' : 'Ask to remove access';

  const send = () => start(async () => {
    setSaid(null); setNote(null);
    let r;
    try {
      r = await sendCds({ id, kind, to: to.trim(), signedBy: name.trim(), people: chosen.map((p) => ({ id: p.id, userId: of(p).userId, code: of(p).code })) });
    } catch {
      r = { ok: false as const, over: true as const, error: 'The CRM did not answer, so this may or may not have gone. Reload the page and look under Sent from here before you try again.' };
    }
    if (r.ok || r.over) { setSaid({ ok: r.ok, text: r.ok ? r.message : r.error }); setTyped({}); setOver(true); setReading(false); }
    else { setNote(r.error); setId(crypto.randomUUID()); } // said beside the button. It did not go, so the next try is a new email
  });

  if (over) return null;
  return (
    <section aria-label={title} className="rounded-lg ring-1 ring-slate-200">
      <h3 className="border-b border-slate-100 px-4 py-3 text-sm font-bold text-navy-deep">{title}</h3>

      {!reading ? (
        <div className="space-y-4 px-4 py-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={`${kind}-to`} className={LABEL}>To</label>
              <input id={`${kind}-to`} type="email" value={to} onChange={(e) => { setTo(e.target.value); setNote(null); }} className={FIELD} />
              {to.trim() !== address && isEmail(to.trim()) && (
                <button type="button" disabled={pending} className="mt-1.5 text-xs font-semibold text-navy underline underline-offset-2"
                  onClick={() => start(async () => { const r = await saveCdsAddress(to.trim()); setNote(r.ok ? 'Saved as the usual address.' : r.error); })}>
                  Use this address every time
                </button>
              )}
              {isEmail(to.trim()) && outsideCds(to.trim()) && <p className="mt-1.5 text-xs font-semibold text-amber-800">This is not a Rutgers address, where CDS is. Check it before you send.</p>}
            </div>
            <div>
              <label htmlFor={`${kind}-by`} className={LABEL}>Signed by, the CDS administrator</label>
              <input id={`${kind}-by`} value={name} maxLength={120} onChange={(e) => { setName(e.target.value); setNote(null); }} className={FIELD} />
            </div>
          </div>
          <ul className="space-y-3">
            {people.map((p) => {
              const t = of(p), look = t.off ? null : lookAgain(p.name, t.userId, t.code);
              return (
                <li key={p.id} className="grid items-end gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,0.8fr)]">
                  <label className="flex items-center gap-2.5 self-center text-sm font-semibold text-navy-deep">
                    <input type="checkbox" checked={!t.off} onChange={(e) => type(p, { off: !e.target.checked })} className="h-4 w-4 accent-navy" />
                    {p.name}
                  </label>
                  <div>
                    <label htmlFor={`${p.id}-u`} className={LABEL}>UserID</label>
                    <input id={`${p.id}-u`} value={t.userId} disabled={t.off} autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} data-1p-ignore data-lpignore="true" className={`${FIELD} disabled:opacity-50`}
                      onChange={(e) => {
                        const userId = e.target.value.replace(/\s/g, '');
                        // The code is the last four of the UserID, so fill it in until someone types their own.
                        const tail = (v: string) => v.match(/\d{4}$/)?.[0] ?? '';
                        type(p, { userId, ...(t.code === tail(t.userId) ? { code: tail(userId) } : {}) });
                      }} />
                  </div>
                  <div>
                    <label htmlFor={`${p.id}-c`} className={LABEL}>Verification code</label>
                    <input id={`${p.id}-c`} value={t.code} disabled={t.off} inputMode="numeric" maxLength={4} autoComplete="off" data-1p-ignore data-lpignore="true" className={`${FIELD} disabled:opacity-50`}
                      onChange={(e) => type(p, { code: e.target.value.replace(/\D/g, '') })} />
                  </div>
                  {look && <p className="text-xs font-semibold text-amber-800 sm:col-span-3">{look}</p>}
                </li>
              );
            })}
          </ul>
          <p className="text-xs leading-relaxed text-slate-600">
            Both numbers hold the last four digits of a Social Security number. They go into this one email and are never saved in the CRM.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className={PRIMARY} onClick={() => (problem ? setNote(problem) : (setNote(null), setReading(true)))}>
              <Eye className="h-4 w-4" /> Read it before sending
            </button>
            <p role="status" className="text-sm text-slate-700">{note}</p>
          </div>
        </div>
      ) : (
        <div className="space-y-4 px-4 py-4">
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-slate-500">From</dt><dd className="break-words font-semibold text-navy-deep">{from.ready ? from.from : 'your own mail'}</dd>
            <dt className="text-slate-500">To</dt><dd className="break-words font-semibold text-navy-deep">{to.trim()}{outsideCds(to.trim()) && <span className="block text-xs text-amber-800">Not a Rutgers address</span>}</dd>
            <dt className="text-slate-500">Subject</dt><dd className="font-semibold text-navy-deep">{mail.subject}</dd>
          </dl>
          <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg bg-slate-50 px-4 py-3 font-sans text-sm leading-relaxed text-slate-800">{mail.text}</pre>
          <div className="flex flex-wrap items-center gap-2">
            {from.ready && (
              <button type="button" disabled={pending} className={PRIMARY} onClick={send}>
                {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} {pending ? 'Sending' : 'Send to CDS'}
              </button>
            )}
            <button type="button" disabled={pending} className={SECONDARY} onClick={() => { setNote(null); setReading(false); }}><ArrowLeft className="h-3.5 w-3.5" /> Change something</button>
            <button type="button" disabled={pending} className={SECONDARY} onClick={async () => {
              try { await navigator.clipboard.writeText(`Subject: ${mail.subject}\n\n${mail.text}`); setCopied(true); setTimeout(() => setCopied(false), 2000); }
              catch { setNote('Copy did not work here. Select the text and copy it.'); }
            }}>
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? 'Copied' : 'Copy the email'}
            </button>
            {!from.ready && (
              <button type="button" disabled={pending} className={SECONDARY} onClick={() => start(async () => {
                const r = await quickCds(chosen.map((p) => p.id), kind === 'request' ? 'requested' : 'removal_requested');
                setSaid({ ok: r.ok, text: r.ok ? 'Marked as sent today.' : r.error });
              })}>
                I sent it myself, mark {chosen.length === 1 ? 'this person' : `all ${chosen.length}`}
              </button>
            )}
          </div>
          <p role="status" className="text-sm font-semibold text-red-700">{note}</p>
        </div>
      )}
    </section>
  );
}
