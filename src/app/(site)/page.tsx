import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, MapPin } from 'lucide-react';
import CountyMap from '@/components/site/CountyMap';
import CTABanner from '@/components/site/CTABanner';
import HomeHero from '@/components/site/HomeHero';
import PhotoReel from '@/components/site/PhotoReel';
import ServiceStack from '@/components/site/ServiceStack';
import Steps from '@/components/site/Steps';
import VettingList from '@/components/site/VettingList';
import Photo from '@/components/site/motion/Photo';
import { LightUp, Rise } from '@/components/site/motion/Words';
import { payLabel } from '@/lib/jobs';
import { PHOTOS } from '@/lib/photos';
import { getOpenJobs } from '@/lib/public-jobs';
import { site } from '@/lib/site';

export const metadata: Metadata = {
  title: { absolute: `${site.name} | ${site.tagline}` },
  description: site.description,
  alternates: { canonical: '/' },
};

const jsonLd = {
  '@context': 'https://schema.org',
  // A home and community based service provider. LocalBusiness is the honest
  // fit; MedicalBusiness would overstate it, HomeAndConstructionBusiness is for contractors.
  '@type': 'LocalBusiness',
  '@id': `${site.url}/#organization`,
  name: site.legalName,
  alternateName: site.name,
  url: site.url,
  logo: `${site.url}${site.logo}`,
  image: `${site.url}/brand/social-card.jpg`,
  slogan: site.slogan,
  description: site.description,
  telephone: site.phone,
  email: site.email,
  areaServed: { '@type': 'State', name: 'New Jersey' },
  address: {
    '@type': 'PostalAddress',
    streetAddress: site.address.street,
    addressLocality: site.address.city,
    addressRegion: site.address.state,
    postalCode: site.address.zip,
    addressCountry: 'US',
  },
  knowsAbout: ['Individual Support', 'Respite Care', 'Community Based Supports', 'NJ Division of Developmental Disabilities'],
};

// The job list here follows the Careers page within a few minutes.
export const revalidate = 300;

const WRAP = 'mx-auto w-full max-w-[84rem] px-5 sm:px-8 lg:px-12';
const H2 = 'text-[clamp(2.4rem,5.4vw,4.2rem)] font-extrabold !leading-[1.02]';

const start = [
  { title: 'Pick a time, or leave your number', body: 'Choose a slot for a free consultation, or ask us to call. A name and a way to reach you is all we need.' },
  { title: 'We talk it through', body: 'We call you and go over what your family member needs and wants. You can ask us anything.' },
  { title: 'We build the plan together', body: 'The plan starts with the person: the routine that works, the goals worth pushing for, and the independence worth protecting.' },
  { title: 'Support begins', body: 'A trained, background-checked Direct Support Professional works to that plan, at home and out in the community.' },
];

export default async function HomePage() {
  const jobs = (await getOpenJobs()).slice(0, 4);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <HomeHero />

      {/* Two kinds of people come here. Each gets a door. */}
      <section aria-label="Where to start" className={`${WRAP} relative grid gap-4 pt-2 md:grid-cols-2 lg:-mt-10 lg:gap-6`}>
        {[
          { href: '/services', title: 'I need support for someone', body: 'See what we do and how it starts.', tone: 'bg-crest-royal text-white' },
          { href: '/careers', title: 'I want to work as a caregiver', body: jobs.length ? 'See open jobs near you and apply in minutes.' : 'See what the work is like and register your interest.', tone: 'bg-crest-sun text-crest-ink' },
        ].map((d, i) => (
          <Link key={d.href} href={d.href} data-m="rise" style={{ '--d': i } as React.CSSProperties} className={`mm-btn mm-lift !justify-between !rounded-[1.25rem] !p-6 !text-left sm:!p-8 ${d.tone}`}>
            <span>
              <span className="block font-display text-2xl font-extrabold leading-tight sm:text-[1.9rem]">{d.title}</span>
              <span className="mt-1.5 block text-lg font-medium">{d.body}</span>
            </span>
            <ArrowRight aria-hidden className="mm-go h-8 w-8" />
          </Link>
        ))}
      </section>

      <section className={`${WRAP} py-24 lg:py-40`}>
        <LightUp
          className="max-w-[22ch] font-display text-[clamp(2.2rem,6.4vw,5.2rem)] font-bold leading-[1.06] tracking-[-0.025em]"
          text="We work with each person and their family to protect the routine that works, the goals worth pushing for, and the independence worth protecting."
        />
        <Link href="/mission" className="mm-link mt-10 inline-block text-lg">Why we do what we do</Link>
      </section>

      <section className={`${WRAP} pb-24 lg:pb-36`}>
        <h2 data-m="words" className={`${H2} mb-10 max-w-[16ch] lg:mb-14`}><Rise text="Three kinds of support, built around the person" /></h2>
        <ServiceStack />
      </section>

      <section className="overflow-hidden bg-crest-mist py-20 lg:py-28">
        <div className={`${WRAP} mb-12 grid gap-5 lg:grid-cols-[1.3fr_1fr] lg:items-end lg:gap-16`}>
          <h2 data-m="words" className={H2}><Rise text="Take part, not just be present" /></h2>
          <p data-m="rise" className="text-lg leading-relaxed sm:text-xl">
            Activities, appointments and the places that matter, with the right level of help alongside.
          </p>
        </div>
        <PhotoReel />
      </section>

      <section className={`${WRAP} grid gap-14 py-24 lg:grid-cols-[1fr_1.1fr] lg:gap-24 lg:py-36`}>
        <div>
          <div className="lg:sticky lg:top-28">
            <h2 data-m="words" className={H2}><Rise text="How it starts" /></h2>
            <Photo photo={PHOTOS.welcome} sizes="(min-width: 1024px) 45vw, 100vw" className="mt-10 aspect-[4/3]" />
          </div>
        </div>
        <div className="lg:pt-28"><Steps steps={start} /></div>
      </section>

      <section data-live="" className="mm-striped mm-dark">
        <div className={`${WRAP} grid items-center gap-14 py-24 lg:grid-cols-[1fr_1.35fr] lg:gap-20 lg:py-32`}>
          <CountyMap className="mx-auto h-auto w-[min(74%,17rem)] lg:w-full lg:max-w-[23rem]" />
          <div>
            <h2 data-m="words" className={H2}><Rise text="Statewide, from one office in South Plainfield" /></h2>
            <p data-m="rise" className="mt-6 max-w-[48ch] text-lg leading-relaxed text-white/90 sm:text-xl">
              The New Jersey Division of Developmental Disabilities has approved MMD to provide community-based support,
              respite and individual support to adults with disabilities.
            </p>
            <p data-m="rise" className="mt-7 flex gap-3 text-lg font-semibold">
              <MapPin aria-hidden className="mt-1 h-5 w-5 shrink-0 text-crest-sun" />
              {site.address.street}, {site.address.city}, {site.address.state} {site.address.zip}
            </p>
          </div>
        </div>
      </section>

      <section className={`${WRAP} grid gap-12 py-24 lg:grid-cols-[1fr_1.25fr] lg:gap-20 lg:py-36`}>
        <div>
          <h2 data-m="words" className={H2}><Rise text="Checked before they ever meet your family" /></h2>
          <p data-m="rise" className="mt-6 max-w-[40ch] text-lg leading-relaxed sm:text-xl">
            Every Direct Support Professional completes all of this before working with a client.
          </p>
          <Photo photo={PHOTOS.cpr} shape="shield" sizes="(min-width: 1024px) 30vw, 80vw" className="mt-10 aspect-[1/1.16] w-[min(100%,22rem)]" />
        </div>
        <VettingList className="content-start lg:pt-3" />
      </section>

      <section className="bg-crest-sun">
        <div className="mx-auto grid w-full max-w-[96rem] lg:grid-cols-[1.1fr_1fr]">
          <Photo photo={PHOTOS.team} shape="pennant" sizes="(min-width: 1024px) 55vw, 100vw" className="aspect-[1/0.72] lg:aspect-auto lg:min-h-[40rem] lg:[--point:4.5rem]" />
          <div className="px-5 pb-20 pt-10 sm:px-8 lg:px-16 lg:py-24">
            <h2 data-m="words" className={H2}><Rise text="Better care starts with you" /></h2>
            <p data-m="rise" className="mt-6 max-w-[44ch] text-lg leading-relaxed sm:text-xl">
              Join our team and make a real difference in the lives of adults with special needs. We are always looking
              for compassionate caregivers.
            </p>
            {jobs.length > 0 && (
              <ul className="mt-8">
                {jobs.map((j, i) => (
                  <li key={j.id} data-m="rise" style={{ '--d': i } as React.CSSProperties} className="border-t-2 border-crest-ink/20 last:border-b-2">
                    <Link href={`/careers/${j.slug}`} className="group flex items-center justify-between gap-5 py-5">
                      <span>
                        <span className="block text-xl font-bold leading-snug group-hover:underline">{j.title}</span>
                        <span className="text-lg">{[j.location, payLabel(j)?.replace(' – ', ' to ')].filter(Boolean).join(', ')}</span>
                      </span>
                      <ArrowRight aria-hidden className="h-6 w-6 shrink-0 transition-transform group-hover:translate-x-1.5" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/careers" className="mm-btn mm-ink mt-9">Explore caregiver jobs <ArrowRight aria-hidden className="mm-go h-5 w-5" /></Link>
          </div>
        </div>
      </section>

      <CTABanner />
    </>
  );
}
