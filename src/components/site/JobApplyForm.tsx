'use client';

import { useState } from 'react';
import { AlertCircle, CheckCircle2, Upload } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { track } from '@vercel/analytics';
import { getAttribution } from '@/lib/attribution';
import { site } from '@/lib/site';
import FormPrivacyNote from '@/components/site/FormPrivacyNote';

const MAX_RESUME_BYTES = 10 * 1024 * 1024;
const field =
  'mt-1.5 w-full rounded-lg border border-gray-300 px-3 py-3 focus:border-crest-ink focus:outline-none focus:ring-1 focus:ring-crest-ink';

/**
 * Applying for one specific job. Unlike the general interest form, this puts
 * the person straight onto the Applicants board under this job, through
 * proj_mmd.apply_to_job(), which refuses if the job has since closed.
 */
export default function JobApplyForm({ jobId, jobTitle }: { jobId: string; jobTitle: string }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [resumeFailed, setResumeFailed] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);

    // Filled in only by bots, which see every field. People never see it.
    if (String(fd.get('website') ?? '')) {
      setDone(true);
      return;
    }

    const name = String(fd.get('name') ?? '').trim();
    const email = String(fd.get('email') ?? '').trim();
    const phone = String(fd.get('phone') ?? '').trim();
    if (!email && !phone) {
      setError('Please give us an email address or a phone number so we can reach you.');
      return;
    }

    setBusy(true);
    setError(null);
    const supabase = createClient();

    let resumePath: string | null = null;
    const resume = fd.get('resume') as File | null;
    if (resume && resume.size > 0) {
      if (resume.size > MAX_RESUME_BYTES) {
        setBusy(false);
        setError('That file is larger than 10MB. Please attach a smaller file.');
        return;
      }
      const safe = resume.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80);
      const path = `applications/${Date.now()}-${crypto.randomUUID().slice(0, 12)}-${safe}`;
      const { error: upErr } = await supabase.storage
        .from('mmd-resumes')
        .upload(path, resume, { upsert: false, contentType: resume.type || undefined });
      setResumeFailed(Boolean(upErr));
      if (!upErr) resumePath = path;
    }

    const { error: rpcErr } = await supabase.rpc('apply_to_job', {
      p_job: jobId,
      p: {
        name,
        email,
        phone,
        resume_url: resumePath,
        notes: String(fd.get('experience') ?? '').trim(),
        answers: {
          area: String(fd.get('area') ?? '').trim() || null,
          availability: String(fd.get('availability') ?? '') || null,
          cpr_first_aid: Boolean(fd.get('cpr')),
          driver_with_vehicle: Boolean(fd.get('driver')),
          applied_via: 'website job page',
          attribution: getAttribution(),
        },
      },
    });

    setBusy(false);
    if (rpcErr) {
      setError(
        /no longer taking/i.test(rpcErr.message)
          ? 'This position has just closed. Please look at our other openings, or call us.'
          : `We could not send that. Please call us on ${site.phone}.`
      );
    } else {
      setDone(true);
      track('lead_submitted', { form: 'job_application' });
    }
  }

  if (done) {
    return (
      <div className="rounded-xl border border-green-200 bg-green-50 p-6">
        <CheckCircle2 className="mb-3 h-7 w-7 text-green-700" />
        <h3 className="text-lg font-bold text-green-900">Application received.</h3>
        <p className="mt-2 text-sm leading-relaxed text-green-900">
          Thank you for applying for <strong>{jobTitle}</strong>. Our hiring team will call you to go through the role
          and check availability. You can also come in during walk-in hours: <strong>{site.walkIn}</strong>, at{' '}
          {site.address.street}, {site.address.city}, {site.address.state}.
        </p>
        {resumeFailed && (
          <p role="alert" className="mt-4 rounded-lg bg-white p-3 text-sm leading-relaxed text-crest-ink ring-1 ring-amber-300">
            <strong>Your resume did not attach.</strong> Everything else came through. Please email the file to{' '}
            <a href={`mailto:${site.email}`} className="font-semibold text-crest-ink underline">{site.email}</a>.
          </p>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>Website <input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>

      <div>
        <label htmlFor="a-name" className="block text-sm font-semibold text-crest-ink">Full name *</label>
        <input id="a-name" name="name" required autoComplete="name" maxLength={200} className={field} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        <div>
          <label htmlFor="a-phone" className="block text-sm font-semibold text-crest-ink">Phone</label>
          <input id="a-phone" name="phone" type="tel" autoComplete="tel" maxLength={40} className={field} />
        </div>
        <div>
          <label htmlFor="a-email" className="block text-sm font-semibold text-crest-ink">Email</label>
          <input id="a-email" name="email" type="email" autoComplete="email" maxLength={200} className={field} />
        </div>
      </div>
      <div>
        <label htmlFor="a-area" className="block text-sm font-semibold text-crest-ink">Town you live in</label>
        <input id="a-area" name="area" maxLength={120} placeholder="e.g. Jersey City" className={field} />
      </div>
      <div>
        <label htmlFor="a-availability" className="block text-sm font-semibold text-crest-ink">Availability</label>
        <select id="a-availability" name="availability" className={`${field} bg-white`}>
          <option value="">Select…</option>
          <option>Weekday days</option>
          <option>Weekday evenings</option>
          <option>Weekends</option>
          <option>Overnights</option>
          <option>Flexible</option>
        </select>
      </div>
      <fieldset className="space-y-2.5">
        <legend className="text-sm font-semibold text-crest-ink">Tick anything that applies</legend>
        <label className="flex items-center gap-3">
          <input type="checkbox" name="cpr" className="h-5 w-5 rounded border-gray-300" />
          <span className="text-sm text-crest-ink/90">I am CPR and First Aid certified</span>
        </label>
        <label className="flex items-center gap-3">
          <input type="checkbox" name="driver" className="h-5 w-5 rounded border-gray-300" />
          <span className="text-sm text-crest-ink/90">I drive and have my own vehicle</span>
        </label>
      </fieldset>
      <div>
        <label htmlFor="a-exp" className="block text-sm font-semibold text-crest-ink">Relevant experience</label>
        <textarea id="a-exp" name="experience" rows={3} maxLength={1500}
          placeholder="Caregiving, supporting adults with disabilities, or related work." className={field} />
      </div>
      <div>
        <span id="a-resume-title" className="block text-sm font-semibold text-crest-ink">Resume (optional)</span>
        <input id="a-resume" name="resume" type="file" aria-labelledby="a-resume-title a-resume-file" accept=".pdf,.doc,.docx,image/jpeg,image/png"
          onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)} className="peer sr-only" />
        <label htmlFor="a-resume" className="mt-1.5 flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-gray-300 px-4 py-3.5 hover:border-crest-ink peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-crest-ink">
          <Upload className="h-5 w-5 shrink-0 text-crest-royal" />
          <span id="a-resume-file" className="truncate text-sm text-crest-ink/75">{fileName ?? 'Attach a PDF or Word file (max 10MB)'}</span>
        </label>
      </div>

      <FormPrivacyNote applicant />

      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}
        </p>
      )}

      <button type="submit" disabled={busy}
        className="w-full rounded-lg bg-crest-sun px-8 py-3.5 font-bold text-crest-ink hover:bg-[#ffd641] disabled:opacity-60">
        {busy ? 'Sending…' : 'Submit application'}
      </button>
    </form>
  );
}
