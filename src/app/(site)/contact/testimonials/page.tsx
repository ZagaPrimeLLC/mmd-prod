import type { Metadata } from 'next';
import Link from 'next/link';
import PageHero from '@/components/site/PageHero';
import CTABanner from '@/components/site/CTABanner';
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
        eyebrow="Share your experience"
        title="Tell us how we are doing"
        lead="Families, support coordinators and our own team: your experience helps us improve."
        image="/images/sidewalk.jpg"
        imageAlt="An MMD support worker accompanying a client in the community"
      />

      <section className="bg-white py-16 md:py-20">
        <div className="mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-12">
          <div className="rounded-2xl bg-cream p-8">
            <h2 className="text-xl font-bold text-navy">Would you share your experience?</h2>
            <p className="mt-3 max-w-2xl leading-relaxed text-gray-700">
              If MMD supports your family and you would be happy for us to publish a few words, we
              would be glad to hear from you. Nothing goes on this page without written permission.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/contact?cta=testimonials" className="rounded-lg bg-navy px-6 py-3 font-bold text-white hover:bg-navy-dark">
                Get in touch
              </Link>
              <a href={site.phoneHref} className="rounded-lg border-2 border-navy px-6 py-3 font-semibold text-navy hover:bg-navy hover:text-white">
                Call {site.phone}
              </a>
            </div>
          </div>
        </div>
      </section>

      <CTABanner />
    </>
  );
}
