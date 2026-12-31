import type { Metadata } from 'next';
import { Clock } from 'lucide-react';
import PageHero from '@/components/site/PageHero';
import CareersForm from '@/components/site/CareersForm';
import JobListings, { type PublicJob } from '@/components/site/JobListings';
import Steps from '@/components/site/Steps';
import VettingList from '@/components/site/VettingList';
import Photo from '@/components/site/motion/Photo';
import { Rise } from '@/components/site/motion/Words';
import { PHOTOS } from '@/lib/photos';
import { getOpenJobs } from '@/lib/public-jobs';
import { site } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Caregiver jobs',
  description:
    'Become a Direct Support Professional with MMD Community Care. Open DSP positions across New Jersey, flexible schedules, full training and certification support.',
  alternates: { canonical: '/careers' },
};

// Publishing or closing a job in the CRM refreshes this page straight away;
// this is only the fallback.
export const revalidate = 300;

const WRAP = 'mx-auto w-full max-w-[84rem] px-5 sm:px-8 lg:px-12';
const H2 = 'text-[clamp(2.3rem,5vw,3.9rem)] font-extrabold !leading-[1.03]';

const perks = [
  { title: 'Flexible schedules', body: 'Part-time, full-time, weekends and overnights. Work the hours that fit your life.' },
  { title: 'Paid training', body: 'Rutgers Boggs Center training and CPR and First Aid certification, with support at every step.' },
  { title: 'Work that matters', body: 'Help adults with disabilities live safely, independently and with dignity in their own community.' },
  { title: 'Room to grow', body: 'Ongoing training on the latest NJ DDD changes, and a path into senior and coordinator roles.' },
];

const steps = [
  { title: 'Apply online', body: 'Pick a position below and send a short application. It takes a couple of minutes.' },
  { title: 'Quick phone call', body: 'Our hiring team calls you to talk through the role and your availability.' },
  { title: 'Meet us in person', body: `Come to the office for your appointment, ${site.walkIn}.` },
  { title: 'Screening and training', body: 'We guide you through background checks, training and certification, then match you with a client.' },
];

export default async function CareersPage() {
  const jobs = await getOpenJobs();
  const listed: PublicJob[] = jobs.map((j) => ({
    id: j.id, slug: j.slug, title: j.title, location: j.location, summary: j.summary,
    employment_type: j.employment_type, work_mode: j.work_mode,
    pay_min: j.pay_min, pay_max: j.pay_max, pay_interval: j.pay_interval, posted_at: j.posted_at,
  }));

  return (
    <>
      <PageHero
        title="Better care starts with you"
        lead="Join a team of dedicated Direct Support Professionals making a real difference in the lives of adults with special needs across New Jersey."
        photo={PHOTOS.team}
      >
        <a href="#openings" className="mm-btn mm-sun">See open positions</a>
      </PageHero>

      <section id="openings" className="mx-auto w-full max-w-[68rem] px-5 py-20 sm:px-8 lg:py-28">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-5">
          <h2 data-m="words" className={H2}><Rise text="Open positions" /></h2>
          <a href="#interest" className="mm-link text-lg">Don&apos;t see a fit? Register your interest</a>
        </div>

        {listed.length > 0 ? (
          <JobListings jobs={listed} />
        ) : (
          <div className="rounded-[1.25rem] bg-crest-mist p-8 text-center">
            <h3 className="text-2xl font-bold">No positions listed right now</h3>
            <p className="mx-auto mt-3 max-w-lg text-lg leading-relaxed">
              We hire continuously across New Jersey. Register your interest below and we will contact you when a case
              opens near you.
            </p>
          </div>
        )}
      </section>

      <section data-live="" className="mm-striped mm-dark">
        <div className={`${WRAP} grid gap-12 py-20 lg:grid-cols-[1fr_1.3fr] lg:gap-20 lg:py-32`}>
          <div>
            <h2 data-m="words" className={H2}><Rise text="Why work with MMD" /></h2>
            <p data-m="rise" className="mt-6 max-w-[38ch] text-lg leading-relaxed text-white/90 sm:text-xl">A New Jersey DDD approved provider that invests in the people who do the work.</p>
            <Photo photo={PHOTOS.gardenSquare} shape="shield" sizes="(min-width: 1024px) 30vw, 80vw" className="mt-10 aspect-[1/1.16] w-[min(100%,22rem)]" />
          </div>
          <dl>
            {perks.map(({ title, body }) => (
              <div key={title} data-m="rise" className="border-t border-white/25 py-7 last:border-b">
                <dt className="font-display text-[1.75rem] font-bold leading-tight text-crest-sun sm:text-4xl">{title}</dt>
                <dd className="mt-2.5 max-w-[50ch] text-lg leading-relaxed text-white/90">{body}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className={`${WRAP} grid gap-14 py-20 lg:grid-cols-[1fr_1.1fr] lg:gap-24 lg:py-32`}>
        <div>
          <div className="lg:sticky lg:top-28">
            <h2 data-m="words" className={H2}><Rise text="How hiring works" /></h2>
            <Photo photo={PHOTOS.mentor} sizes="(min-width: 1024px) 45vw, 100vw" className="mt-9 aspect-[4/3]" />
          </div>
        </div>
        <div className="lg:pt-24"><Steps steps={steps} /></div>
      </section>

      <section className="bg-crest-mist">
        <div className={`${WRAP} grid gap-10 py-20 lg:grid-cols-[1fr_1.25fr] lg:gap-20 lg:py-28`}>
          <div>
            <h2 data-m="words" className={H2}><Rise text="What every role requires" /></h2>
            <Photo photo={PHOTOS.cpr} sizes="(min-width: 1024px) 40vw, 100vw" className="mt-9 aspect-[4/3]" />
          </div>
          <VettingList className="content-start" />
        </div>
      </section>

      <section id="interest" className={`${WRAP} grid items-start gap-12 py-20 lg:grid-cols-[1fr_1.25fr] lg:gap-20 lg:py-28`}>
        <div>
          <h2 data-m="words" className={H2}><Rise text="Don't see the right role?" /></h2>
          <p className="mt-5 max-w-[46ch] text-lg leading-relaxed">
            We take on new clients across New Jersey all the time. Tell us where and when you can work, and we will call
            you as soon as a case opens near you.
          </p>
          <div className="mt-8 rounded-[1.25rem] bg-crest-sun p-6 sm:p-7">
            <p className="flex items-center gap-2.5 text-xl font-bold"><Clock aria-hidden className="h-5 w-5" /> Prefer to come in?</p>
            <p className="mt-2 text-lg leading-relaxed">
              Walk-in hours for applications and paperwork are <strong>{site.walkIn}</strong> at {site.address.street},{' '}
              {site.address.city}, {site.address.state} {site.address.zip}.
            </p>
            <a href={site.phoneHref} className="mt-4 inline-block font-bold underline underline-offset-4">Or call {site.phone}</a>
          </div>
        </div>
        <div className="rounded-[1.25rem] bg-white p-6 shadow-[0_30px_70px_-40px_rgb(19_28_79/60%),0_0_0_1px_#dbe8fb] sm:p-9">
          <h3 className="text-3xl font-bold">Register your interest</h3>
          <p className="mt-2 text-lg">It takes a couple of minutes. We will call you to talk it through.</p>
          <div className="mt-7"><CareersForm /></div>
        </div>
      </section>
    </>
  );
}
