'use client';

import { useState } from 'react';
import { Phone, CheckCircle2, AlertCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { track } from '@vercel/analytics';
import { getAttribution } from '@/lib/attribution';
import { site } from '@/lib/site';
import FormPrivacyNote from '@/components/site/FormPrivacyNote';

/**
 * A call back request, and nothing more. There is no message box and no service
 * picker on purpose: this database is not set up for health information, so what
 * a person needs is talked through on the phone.
 */
export default function ContactForm({ sourcePage = '/contact' }: { sourcePage?: string }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    // Which button on the site sent them here. Read from the link, nothing
    // tracked about the person and no cookie set.
    const cta = new URLSearchParams(window.location.search).get('cta')?.replace(/[^a-z0-9-]/gi, '').slice(0, 40) || null;

    const fd = new FormData(e.currentTarget);
    const bestTime = String(fd.get('best_time') ?? '');
    const payload = {
      name: String(fd.get('name') ?? '').trim(),
      email: String(fd.get('email') ?? '').trim() || null,
      phone: String(fd.get('phone') ?? '').trim() || null,
      service_interested: null,
      message: bestTime ? `Best time to call: ${bestTime}` : null,
      source_page: sourcePage,
      cta,
      attribution: getAttribution(),
    };

    if (!payload.email && !payload.phone) {
      setBusy(false);
      setError('Please give us either an email address or a phone number so we can reply.');
      return;
    }

    const { error } = await createClient().from('inquiries').insert(payload);
    setBusy(false);
    if (error) setError(`We could not send that. Please call us on ${site.phone}.`);
    else { setDone(true); track('lead_submitted', { form: 'contact' }); }
  }

  if (done) {
    return (
      <div className="rounded-xl border border-green-200 bg-green-50 p-6">
        <CheckCircle2 className="mb-3 h-7 w-7 text-green-700" />
        <h3 className="text-lg font-bold text-green-900">Thank you. We have your request.</h3>
        <p className="mt-2 text-sm leading-relaxed text-green-900">
          Someone from our team will call or email you within one business day. If it is urgent,
          please call <a href={site.phoneHref} className="font-semibold underline">{site.phone}</a>.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="name" className="block text-sm font-semibold text-crest-ink">Your name</label>
          <input id="name" name="name" required autoComplete="name"
            className="mt-1.5 w-full rounded-lg border border-gray-300 px-3 py-3 focus:border-crest-ink focus:outline-none focus:ring-1 focus:ring-crest-ink" />
        </div>
        <div>
          <label htmlFor="phone" className="block text-sm font-semibold text-crest-ink">Phone</label>
          <input id="phone" name="phone" type="tel" autoComplete="tel"
            className="mt-1.5 w-full rounded-lg border border-gray-300 px-3 py-3 focus:border-crest-ink focus:outline-none focus:ring-1 focus:ring-crest-ink" />
        </div>
      </div>

      <div>
        <label htmlFor="email" className="block text-sm font-semibold text-crest-ink">Email</label>
        <input id="email" name="email" type="email" autoComplete="email"
          className="mt-1.5 w-full rounded-lg border border-gray-300 px-3 py-3 focus:border-crest-ink focus:outline-none focus:ring-1 focus:ring-crest-ink" />
        <p className="mt-1.5 text-xs text-crest-ink/75">Give us a phone number or an email, whichever you prefer we use.</p>
      </div>

      <div>
        <label htmlFor="best-time" className="block text-sm font-semibold text-crest-ink">
          Best time to call <span className="font-normal text-crest-ink/75">(optional)</span>
        </label>
        <select id="best-time" name="best_time"
          className="mt-1.5 w-full rounded-lg border border-gray-300 bg-white px-3 py-3 focus:border-crest-ink focus:outline-none focus:ring-1 focus:ring-crest-ink">
          <option value="">Any time</option>
          <option>Morning</option>
          <option>Afternoon</option>
          <option>Evening</option>
        </select>
      </div>

      <FormPrivacyNote />

      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={busy}
          className="rounded-lg bg-crest-ink px-8 py-3.5 font-bold text-white hover:bg-crest-royal disabled:opacity-60">
          {busy ? 'Sending…' : 'Ask us to call me'}
        </button>
        <a href={site.phoneHref} className="inline-flex items-center gap-2 font-semibold text-crest-ink">
          <Phone className="h-4 w-4" /> or call {site.phone}
        </a>
      </div>
    </form>
  );
}
