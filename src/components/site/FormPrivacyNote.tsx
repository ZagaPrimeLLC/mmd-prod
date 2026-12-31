import Link from 'next/link';
import { site } from '@/lib/site';

/**
 * Shown on every public form. It tells people what not to send us here and
 * where to read what we do with what they do send.
 */
export default function FormPrivacyNote({ applicant = false }: { applicant?: boolean }) {
  if (applicant) {
    return (
      <p className="rounded-lg border border-gray-200 bg-crest-mist p-3 text-xs leading-relaxed text-crest-ink/75">
        Please leave your Social Security number, date of birth and any health details out of this form
        and your resume. We use what you send to review your application and contact you about work.
        Read our{' '}
        <Link href="/privacy" className="font-semibold text-crest-ink underline">
          Privacy Policy
        </Link>
        .
      </p>
    );
  }
  return (
    <p className="rounded-lg border border-gray-200 bg-crest-mist p-3 text-xs leading-relaxed text-crest-ink/75">
      We only ask how to reach you. Please do not add anything about health, care needs or Medicaid
      here. We will talk that through when we call, or you can call us on{' '}
      <a href={site.phoneHref} className="font-semibold text-crest-ink underline">
        {site.phone}
      </a>
      . We use what you send to contact you and to keep a record of your request. Read our{' '}
      <Link href="/privacy" className="font-semibold text-crest-ink underline">
        Privacy Policy
      </Link>
      .
    </p>
  );
}
