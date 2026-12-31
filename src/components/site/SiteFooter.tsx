import Link from 'next/link';
import Image from 'next/image';
import { Clock, Mail, MapPin, Phone } from 'lucide-react';
import { site } from '@/lib/site';
import NewsletterSignup from '@/components/site/NewsletterSignup';
import MotionToggle from '@/components/site/motion/MotionToggle';

const links = [
  ['/services', 'Our services'],
  ['/about', 'About us'],
  ['/mission', 'Mission and vision'],
  ['/careers', 'Caregiver jobs'],
  ['/contact?cta=footer', 'Book a consultation'],
  ['/contact/testimonials', 'Share your experience'],
];

const legal = [
  ['/privacy', 'Privacy Policy'],
  ['/notice-of-privacy-practices', 'Notice of Privacy Practices'],
  ['/nondiscrimination', 'Nondiscrimination and Language Assistance'],
  ['/accessibility', 'Accessibility'],
  ['/terms', 'Terms of Use'],
];

export default function SiteFooter() {
  return (
    <footer className="mm-dark">
      <div className="mx-auto grid w-full max-w-[84rem] gap-12 px-5 pb-12 pt-16 sm:px-8 md:grid-cols-2 lg:grid-cols-[1.3fr_1fr_0.8fr_1.2fr] lg:gap-10 lg:px-12 lg:pt-20">
        <div>
          <Image src={site.logo} alt={`${site.legalName} logo`} width={616} height={484} sizes="160px" className="-ml-3 h-28 w-auto" />
          <p className="mt-4 font-display text-xl font-bold">{site.legalName}</p>
          <p className="font-semibold text-crest-sun">{site.slogan}</p>
          <p className="mt-3 max-w-[36ch] leading-relaxed text-white/85">
            A New Jersey DDD approved statewide provider of community support, respite and individual support for
            adults with disabilities.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-bold">Reach us</h2>
          <ul className="mt-4 space-y-4 text-white/90">
            <li className="flex gap-3"><Phone aria-hidden className="mt-1 h-4 w-4 shrink-0 text-crest-sun" /><a href={site.phoneHref} className="font-semibold hover:text-crest-sun">{site.phone}</a></li>
            <li className="flex gap-3"><Mail aria-hidden className="mt-1 h-4 w-4 shrink-0 text-crest-sun" /><a href={`mailto:${site.email}`} className="break-all hover:text-crest-sun">{site.email}</a></li>
            <li className="flex gap-3"><MapPin aria-hidden className="mt-1 h-4 w-4 shrink-0 text-crest-sun" /><span>{site.address.street}, {site.address.city}, {site.address.state} {site.address.zip}</span></li>
            <li className="flex gap-3"><Clock aria-hidden className="mt-1 h-4 w-4 shrink-0 text-crest-sun" /><span>Walk-in paperwork: {site.walkIn}</span></li>
          </ul>
        </div>

        <div>
          <h2 className="text-lg font-bold">Pages</h2>
          <ul className="mt-3 text-white/90">
            {links.map(([href, label]) => (
              <li key={href}><Link href={href} className="block py-1.5 hover:text-crest-sun">{label}</Link></li>
            ))}
          </ul>
        </div>

        <div>
          <h2 className="mb-4 text-lg font-bold">Stay in touch</h2>
          <NewsletterSignup />
        </div>
      </div>

      <div className="border-t border-white/15">
        <div className="mx-auto w-full max-w-[84rem] px-5 py-8 sm:px-8 lg:px-12">
          {/* Section 1557 requires this to sit somewhere conspicuous on the site. */}
          <p className="font-semibold text-crest-sun">
            Language assistance services and aids for effective communication are available free of charge.{' '}
            <a href={site.phoneHref} className="underline hover:text-white">Call {site.phone}</a>.
          </p>
          <ul className="mt-4 flex flex-wrap gap-x-6 text-sm text-white/85">
            {legal.map(([href, label]) => (
              <li key={href}><Link href={href} className="block py-1.5 hover:text-white hover:underline">{label}</Link></li>
            ))}
          </ul>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-4 text-sm text-white/75">
            <p>
              &copy; {new Date().getFullYear()} {site.legalName}. All rights reserved. The people pictured on this site
              are illustrations, not MMD clients or staff.
            </p>
            <MotionToggle className="bg-white/10 text-white hover:bg-white/20" />
          </div>
        </div>
      </div>
    </footer>
  );
}
