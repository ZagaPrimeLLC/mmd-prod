import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import CTABanner from '@/components/site/CTABanner';
import PageHero from '@/components/site/PageHero';
import VettingList, { Tick } from '@/components/site/VettingList';
import Photo from '@/components/site/motion/Photo';
import { Rise } from '@/components/site/motion/Words';
import { PHOTOS } from '@/lib/photos';
import { serviceDetail } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Our services',
  description:
    'Individual Support, Respite Care and Community Support for adults with developmental disabilities across New Jersey. NJ DDD approved provider.',
  alternates: { canonical: '/services' },
};

const WRAP = 'mx-auto w-full max-w-[84rem] px-5 sm:px-8 lg:px-12';
const H2 = 'text-[clamp(2.3rem,5vw,3.9rem)] font-extrabold !leading-[1.03]';

const PICTURES = {
  'individual-support': [PHOTOS.boardgameTall, PHOTOS.routine],
  'respite-care': [PHOTOS.albumTall, PHOTOS.jigsaw],
  'community-support': [PHOTOS.walkTall, PHOTOS.cafe],
} as const;

const expect = [
  ['Personal care', 'Help with daily living: bathing, dressing, grooming and toileting.'],
  ['Companionship', 'Activities that support social and emotional well-being.'],
  ['Respite care', 'Temporary relief for primary caregivers.'],
  ['Medical coordination', 'Appointments coordinated and medication reminders given.'],
];

export default function ServicesPage() {
  return (
    <>
      <PageHero
        title="Support that fits the person"
        lead="The State of New Jersey Division of Developmental Disabilities has approved our agency to provide community-based support, respite and individual support to adults with disabilities."
        photo={PHOTOS.gardenSquare}
      >
        <ul className="flex flex-wrap gap-2.5">
          {serviceDetail.map((s) => (
            <li key={s.slug}><a href={`#${s.slug}`} className="inline-flex min-h-12 items-center rounded-full bg-white px-5 font-bold shadow-sm hover:bg-crest-ink hover:text-white">{s.name}</a></li>
          ))}
        </ul>
      </PageHero>

      {serviceDetail.map((s, i) => {
        const [main, second] = PICTURES[s.slug];
        const flip = i % 2 === 1;
        return (
          <section key={s.slug} id={s.slug} className={flip ? 'bg-crest-mist' : undefined}>
            <div className={`${WRAP} grid items-center gap-12 py-20 lg:grid-cols-2 lg:gap-20 lg:py-32`}>
              <div className={`relative pb-[16%] ${flip ? 'lg:order-2' : ''}`}>
                <Photo photo={main} sizes="(min-width: 1024px) 45vw, 100vw" className={`aspect-[1/1.08] w-[90%] ${flip ? 'ml-auto' : ''}`} />
                <Photo photo={second} sizes="(min-width: 1024px) 22vw, 50vw" className={`absolute bottom-0 aspect-[4/3] w-[52%] ${flip ? 'left-0 shadow-[0_0_0_10px_#eef4fd]' : 'right-0 shadow-[0_0_0_10px_#fff]'}`} />
              </div>
              <div>
                <h2 data-m="words" className={H2}><Rise text={s.name} /></h2>
                <p data-m="rise" className="mt-5 max-w-[34ch] text-xl font-semibold leading-snug text-crest-royal sm:text-2xl">{s.lead}</p>
                <div className="mt-6 max-w-[54ch] space-y-4 text-lg leading-relaxed">
                  {s.body.map((para) => <p key={para} data-m="rise">{para}</p>)}
                </div>
                <ul data-m="ticks" className="mt-8 grid gap-x-8 gap-y-3.5 sm:grid-cols-2">
                  {s.includes.map((item, n) => (
                    <li key={item} className="flex gap-3 text-lg font-semibold leading-snug" style={{ '--d': n } as React.CSSProperties}><Tick />{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        );
      })}

      <section data-live="" className="mm-striped mm-dark">
        <div className={`${WRAP} py-20 lg:py-28`}>
          <h2 data-m="words" className={`${H2} max-w-[16ch]`}><Rise text="What to expect from MMD" /></h2>
          <dl className="mt-10 grid gap-x-16 md:grid-cols-2 lg:mt-14">
            {expect.map(([title, body], i) => (
              <div key={title} data-m="rise" style={{ '--d': i % 2 } as React.CSSProperties} className="border-t border-white/25 py-7">
                <dt className="font-display text-2xl font-bold text-crest-sun sm:text-3xl">{title}</dt>
                <dd className="mt-2 text-lg leading-relaxed text-white/90">{body}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className={`${WRAP} grid gap-12 py-20 lg:grid-cols-[1fr_1.25fr] lg:gap-20 lg:py-32`}>
        <div>
          <h2 data-m="words" className={H2}><Rise text="How our staff are vetted" /></h2>
          <p data-m="rise" className="mt-6 max-w-[42ch] text-lg leading-relaxed sm:text-xl">
            Every Direct Support Professional completes our full onboarding process before they work with a client.
          </p>
          <Photo photo={PHOTOS.cpr} sizes="(min-width: 1024px) 40vw, 100vw" className="mt-9 aspect-[4/3]" />
        </div>
        <div>
          <VettingList />
          <Link href="/contact?cta=services-page" className="mm-btn mm-ink mt-8 w-full sm:w-auto">Book a free consultation <ArrowRight aria-hidden className="mm-go h-5 w-5" /></Link>
        </div>
      </section>

      <CTABanner />
    </>
  );
}
