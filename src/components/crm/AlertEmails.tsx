'use client';

import { useState, useTransition } from 'react';
import { Check, Copy } from 'lucide-react';
import { makeAlertEmailKey, stopAlertEmails, testAlertEmail, type Result } from '@/app/(dashboard)/dashboard/settings/actions';
import { ago } from '@/components/crm/ui';

export type AlertEmailSetup = { key_made_at: string | null; last_sent_at: string | null; last_error: string | null; last_error_at: string | null };

const QUIET = 'rounded-lg px-3 py-1.5 text-xs font-semibold text-navy ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60';

/** Switching the emails on, and whether they are going out. */
export default function AlertEmails({ setup, ticked }: { setup: AlertEmailSetup | null; ticked: number }) {
  const [key, setKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const on = !!setup?.key_made_at;

  function make() {
    if (on && !confirm('Make a new key? The one in Vercel stops working until you replace it.')) return;
    setMsg(null);
    start(async () => {
      const r = await makeAlertEmailKey();
      if (r.ok) setKey(r.key); else setMsg({ ok: false, text: r.error });
    });
  }
  function act(fn: () => Promise<Result>) {
    setMsg(null);
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? { ok: true, text: r.note ?? 'Saved.' } : { ok: false, text: r.error });
    });
  }

  return (
    <section aria-labelledby="alert-emails" className="rounded-lg p-4 text-sm ring-1 ring-slate-200">
      <h3 id="alert-emails" className="font-semibold text-navy-deep">
        {!on ? 'Emails are off' : setup.last_error ? 'The last email did not go' : setup.last_sent_at ? 'Emails are on' : 'Key made, nothing sent yet'}
      </h3>
      <p className="mt-0.5 leading-relaxed text-slate-600">
        {!on ? 'Make the sending key, put it in Vercel as MMD_ALERT_EMAIL_KEY, then deploy again.'
          : setup.last_error ? `${setup.last_error}, ${ago(setup.last_error_at!)}. It tries again every five minutes.`
          : setup.last_sent_at ? `Last one sent ${ago(setup.last_sent_at)}.` : 'Send yourself a test once the key is in Vercel.'}
        {' '}{ticked === 0 ? 'Nobody is ticked yet.' : `${ticked} ${ticked === 1 ? 'person is' : 'people are'} ticked.`}
      </p>

      {key && (
        <div role="status" className="mt-3 rounded-lg bg-amber-50 p-4 ring-1 ring-amber-200">
          <p className="font-bold text-amber-900">Copy this key now. It will not be shown again.</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded bg-white px-3 py-2 text-xs text-slate-900 ring-1 ring-amber-200">{key}</code>
            <button type="button" aria-label="Copy key" className="rounded-lg bg-white p-2 text-slate-600 ring-1 ring-amber-200 hover:text-navy"
              onClick={() => navigator.clipboard.writeText(key).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>
              {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>
          <button type="button" onClick={() => setKey(null)} className="mt-3 text-xs font-semibold text-amber-900 underline">It is in Vercel now</button>
        </div>
      )}
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`mt-3 rounded-lg px-3 py-2 ring-1 ${msg.ok ? 'bg-emerald-50 text-emerald-900 ring-emerald-200' : 'bg-red-50 text-red-800 ring-red-200'}`}>{msg.text}</p>}

      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={make}
          className={on ? QUIET : 'rounded-lg bg-navy px-3 py-1.5 text-xs font-bold text-white hover:bg-navy-dark disabled:opacity-60'}>
          {on ? 'Make a new key' : 'Make the sending key'}
        </button>
        {on && <button type="button" disabled={pending} onClick={() => act(testAlertEmail)} className={QUIET}>Send me a test</button>}
        {on && <button type="button" disabled={pending} onClick={() => { if (confirm('Stop all alert emails? The bell keeps working.')) act(stopAlertEmails); }} className={QUIET}>Turn emails off</button>}
      </div>
    </section>
  );
}
