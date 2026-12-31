import type { Metadata } from 'next';
import Link from 'next/link';
import PageHero from '@/components/site/PageHero';
import CTABanner from '@/components/site/CTABanner';
import { PHOTOS } from '@/lib/photos';
import { site } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Share Your Experience',
  description:
    'Families, support coordinators and staff: tell us about your experience with MMD Community Care.',
  alternates: { canonical: '/contact/testimonials' },
};

export default function TestimonialsPage() {
  return (
    <>
      <PageHero
        title="Tell us how we are doing"
        lead="Families, support coordinators and our own team: your experience helps us improve."
        photo={PHOTOS.porch}
      />

      <section className="mx-auto w-full max-w-[84rem] px-5 py-20 sm:px-8 lg:px-12 lg:py-28">
        <div data-m="rise" className="rounded-[1.6rem] bg-crest-sun p-7 sm:p-12 lg:p-16">
          <h2 className="max-w-[18ch] text-[clamp(2.1rem,4.6vw,3.5rem)] font-extrabold">Would you share your experience?</h2>
          <p className="mt-5 max-w-[60ch] text-lg leading-relaxed sm:text-xl">
            If MMD supports your family and you would be happy for us to publish a few words, we would be glad to hear from
            you. Nothing goes on this page without written permission.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link href="/contact?cta=testimonials" className="mm-btn mm-ink">Get in touch</Link>
            <a href={site.phoneHref} className="mm-btn mm-line">Call {site.phone}</a>
          </div>
        </div>
      </section>

      <CTABanner photo={PHOTOS.boardgameTall} />
    </>
  );
}
