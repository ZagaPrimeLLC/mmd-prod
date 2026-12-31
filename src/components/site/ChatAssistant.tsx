'use client';

import { useEffect, useRef, useState } from 'react';
import { MessageCircle, X, Send, CheckCircle2, CalendarCheck } from 'lucide-react';
import { CHAT } from '@/lib/chat-script';
import { createClient } from '@/lib/supabase/client';
import { track } from '@vercel/analytics';
import { getAttribution } from '@/lib/attribution';
import { site } from '@/lib/site';

type Line = { from: 'bot' | 'user'; text: string };

export default function ChatAssistant() {
  const [open, setOpen] = useState(false);
  const [node, setNode] = useState('start');
  const [lines, setLines] = useState<Line[]>([]);
  const [capturing, setCapturing] = useState(false);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  // Only whether someone came about work or as a support coordinator. What a
  // family picks could describe a person's care, so it is never kept or sent.
  const topic = useRef<'job' | 'coordinator' | null>(null);

  useEffect(() => {
    if (open && lines.length === 0) push('start');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [lines, capturing, sent]);

  // Opening moves the keyboard into the panel, and Escape closes it again.
  useEffect(() => {
    if (!open) return;
    panel.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      setOpen(false);
      launcher.current?.focus();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  function push(id: string) {
    const n = CHAT[id];
    if (!n) return;
    setNode(id);
    if (n.capture === 'lead') { setCapturing(true); return; }
    setLines((l) => [...l, ...n.say.map((t) => ({ from: 'bot' as const, text: t }))]);
  }

  function choose(label: string, next: string) {
    if (next === 'job' || next === 'coordinator') topic.current = next;
    setLines((l) => [...l, { from: 'user', text: label }]);
    // The button just pressed is about to go, so keep the keyboard in the panel.
    setTimeout(() => { push(next); panel.current?.focus(); }, 250);
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get('name') ?? '').trim();
    const phone = String(fd.get('phone') ?? '').trim();
    const email = String(fd.get('email') ?? '').trim();

    if (!phone && !email) {
      setBusy(false);
      setError('Please leave a phone number or an email so we can reply.');
      return;
    }

    const { error } = await createClient().from('inquiries').insert({
      name,
      phone: phone || null,
      email: email || null,
      service_interested: 'chat-assistant',
      message:
        topic.current === 'job'
          ? 'Asked for a call about working at MMD.'
          : topic.current === 'coordinator'
            ? 'Support coordinator, asked for a call.'
            : 'Asked for a call back.',
      source_page: '/chat',
      attribution: getAttribution(),
    });

    setBusy(false);
    if (error) setError(`Could not send that. Please call ${site.phone}.`);
    else { setSent(true); setCapturing(false); track('lead_submitted', { form: 'chat' }); }
  }

  const current = CHAT[node];

  return (
    <>
      <div className="mm-chat fixed bottom-5 right-4 z-[60] grid h-16 w-16 place-items-center">
        {!open && (
          <span
            aria-hidden="true"
            className="mmd-chat-halo pointer-events-none absolute inset-0 rounded-full bg-crest-sun"
          />
        )}
        <button
          ref={launcher}
          type="button"
          data-area="chat"
          data-cta={open ? undefined : 'open-chat'}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={open ? 'Close the assistant' : 'Open the assistant'}
          className={`relative grid h-14 w-14 place-items-center rounded-full bg-crest-sun text-crest-ink transition hover:bg-[#ffd641] ${open ? 'shadow-xl' : 'mmd-chat-fab'}`}
        >
          {open ? <X className="h-6 w-6" /> : <MessageCircle className="h-7 w-7" />}
        </button>
      </div>

      {open && (
        <div
          ref={panel}
          role="dialog"
          data-area="chat"
          aria-label="MMD assistant"
          tabIndex={-1}
          className="fixed bottom-24 right-5 z-[60] flex max-h-[min(34rem,calc(100dvh-8rem))] w-[calc(100vw-2.5rem)] flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl sm:w-[23rem]"
        >
          <div className="shrink-0 bg-crest-ink px-5 py-4 text-white">
            <p className="font-bold">MMD Community Care</p>
            <p className="text-xs text-gray-200">We reply to messages within one business day</p>
          </div>

          <div className="relative flex-1 space-y-3 overflow-y-auto px-4 py-4">
            <div role="log" aria-label="Conversation" className="space-y-3">
            {lines.map((l, i) => (
              <p
                key={i}
                className={
                  l.from === 'bot'
                    ? 'max-w-[85%] rounded-2xl rounded-tl-sm bg-crest-mist px-3.5 py-2.5 text-sm leading-relaxed text-crest-ink'
                    : 'ml-auto max-w-[85%] rounded-2xl rounded-tr-sm bg-crest-ink px-3.5 py-2.5 text-sm text-white'
                }
              >
                <span className="sr-only">{l.from === 'bot' ? 'Assistant: ' : 'You: '}</span>
                {l.text}
              </p>
            ))}
            </div>

            {sent && (
              <div role="status" className="rounded-xl bg-green-50 p-4">
                <CheckCircle2 className="mb-2 h-6 w-6 text-green-700" />
                <p className="text-sm leading-relaxed text-green-900">
                  Thank you. Your details are with the office and someone will call you. For anything
                  urgent, call <a href={site.phoneHref} className="font-semibold underline">{site.phone}</a>.
                </p>
              </div>
            )}

            {capturing && (
              <form onSubmit={submit} className="space-y-2.5 rounded-xl bg-crest-mist p-3.5">
                <label className="block text-sm font-semibold text-crest-ink">
                  Your name
                  <input name="name" required autoComplete="name"
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm font-normal" />
                </label>
                <label className="block text-sm font-semibold text-crest-ink">
                  Phone
                  <input name="phone" type="tel" autoComplete="tel"
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm font-normal" />
                </label>
                <label className="block text-sm font-semibold text-crest-ink">
                  Email
                  <input name="email" type="email" autoComplete="email"
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm font-normal" />
                </label>
                <p className="text-xs leading-relaxed text-crest-ink/75">
                  A phone number or an email is enough. We will talk through the details when we call.{' '}
                  <a href="/privacy" className="font-semibold text-crest-ink underline">Privacy Policy</a>
                </p>
                {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
                <button type="submit" disabled={busy}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-crest-ink px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">
                  <Send className="h-4 w-4" /> {busy ? 'Sending…' : 'Send to the office'}
                </button>
              </form>
            )}

            <div ref={endRef} />
          </div>

          {!capturing && !sent && current?.link && (
            <div className="shrink-0 border-t border-gray-100 px-4 py-3">
              <a href={current.link.href}
                className="flex items-center justify-center gap-2 rounded-lg bg-crest-sun px-3.5 py-2.5 text-sm font-bold text-crest-ink">
                <CalendarCheck className="h-4 w-4" /> {current.link.label}
              </a>
            </div>
          )}

          {!capturing && !sent && current?.options && (
            <div className="shrink-0 space-y-2 border-t border-gray-100 px-4 py-3">
              {current.options.map((o) => (
                <button key={o.id} type="button" onClick={() => choose(o.label, o.next)}
                  className="w-full rounded-lg border border-crest-ink px-3.5 py-2.5 text-left text-sm font-medium text-crest-ink hover:bg-crest-ink hover:text-white">
                  {o.label}
                </button>
              ))}
            </div>
          )}

          {!capturing && !sent && !current?.options && !current?.link && (
            <div className="shrink-0 border-t border-gray-100 px-4 py-3">
              <a href={site.phoneHref} className="block rounded-lg bg-crest-sun px-3.5 py-2.5 text-center text-sm font-bold text-crest-ink">
                Call {site.phone}
              </a>
            </div>
          )}
        </div>
      )}
    </>
  );
}
