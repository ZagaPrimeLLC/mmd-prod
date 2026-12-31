import type { ReactNode } from 'react';
import Link from 'next/link';
import { Rise } from '@/components/site/motion/Words';
import { site } from '@/lib/site';

export function Section({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <section className="mt-12 first:mt-0">
      <h2 className="text-2xl font-bold md:text-3xl">{heading}</h2>
      <div className="mt-4 space-y-4 text-[1.0625rem] leading-relaxed text-crest-ink/90">{children}</div>
    </section>
  );
}

export default function LegalLayout({
  title,
  intro,
  effective,
  children,
}: {
  title: string;
  intro?: string;
  effective: string;
  children: ReactNode;
}) {
  return (
    <>
      <section data-live="" className="mm-striped mm-dark py-16 lg:py-24">
        <div className="mx-auto w-full max-w-4xl px-5 sm:px-8 lg:px-12">
          <h1 data-m="words" className="text-[clamp(2.3rem,6vw,4rem)] font-extrabold !leading-[1.03]"><Rise text={title} /></h1>
          {intro && <p data-m="rise" className="mt-6 text-lg leading-relaxed text-white/90 sm:text-xl">{intro}</p>}
          <p className="mt-6 text-white/80">{site.legalName}. Effective {effective}</p>
        </div>
      </section>

      <div className="bg-white py-14 md:py-20">
        <div className="mx-auto w-full max-w-4xl px-5 sm:px-8 lg:px-12">{children}</div>
      </div>

      <div className="border-t border-gray-100 bg-crest-mist py-10">
        <div className="mx-auto w-full max-w-4xl px-5 sm:px-8 lg:px-12">
          <p className="text-sm font-semibold text-crest-ink">Questions about this notice</p>
          <p className="mt-2 text-sm leading-relaxed text-crest-ink/90">
            Call{' '}
            <a href={site.phoneHref} className="font-semibold text-crest-ink underline">
              {site.phone}
            </a>
            , email{' '}
            <a href={`mailto:${site.email}`} className="font-semibold text-crest-ink underline">
              {site.email}
            </a>
            , or write to {site.address.street}, {site.address.city}, {site.address.state}{' '}
            {site.address.zip}.
          </p>
          <p className="mt-4 text-sm text-crest-ink/75">
            <Link href="/privacy" className="underline hover:text-crest-ink">Privacy Policy</Link>
            {' · '}
            <Link href="/notice-of-privacy-practices" className="underline hover:text-crest-ink">Notice of Privacy Practices</Link>
            {' · '}
            <Link href="/nondiscrimination" className="underline hover:text-crest-ink">Nondiscrimination and Language Assistance</Link>
            {' · '}
            <Link href="/accessibility" className="underline hover:text-crest-ink">Accessibility</Link>
            {' · '}
            <Link href="/terms" className="underline hover:text-crest-ink">Terms of Use</Link>
          </p>
        </div>
      </div>
    </>
  );
}
