import type { Metadata } from 'next';
import Link from 'next/link';
import { MapPin, Clock } from 'lucide-react';
import CountyMap from '@/components/site/CountyMap';
import CTABanner from '@/components/site/CTABanner';
import PageHero from '@/components/site/PageHero';
import VettingList from '@/components/site/VettingList';
import Photo from '@/components/site/motion/Photo';
import { LightUp, Rise } from '@/components/site/motion/Words';
import { PHOTOS } from '@/lib/photos';
import { site } from '@/lib/site';

export const metadata: Metadata = {
  title: 'About us',
  description:
    'MMD Community Care is a New Jersey DDD approved statewide provider serving adults with special needs across New Jersey from our South Plainfield office.',
  alternates: { canonical: '/about' },
};

const WRAP = 'mx-auto w-full max-w-[84rem] px-5 sm:px-8 lg:px-12';
const H2 = 'text-[clamp(2.3rem,5vw,3.9rem)] font-extrabold !leading-[1.03]';

export default function AboutPage() {
  return (
    <>
      <PageHero
        title="Care built around the person, not the paperwork"
        lead="We are a New Jersey DDD approved statewide provider of community support, respite and individual support for adults with disabilities."
        photo={PHOTOS.porch}
      />

      <section className={`${WRAP} py-20 lg:py-32`}>
        <LightUp
          className="max-w-[26ch] font-display text-[clamp(2rem,5.4vw,4.2rem)] font-bold leading-[1.08] tracking-[-0.025em]"
          text="Our clients are our top priority. We treat every individual with respect, dignity and kindness."
        />
      </section>

      <section className={`${WRAP} grid items-center gap-12 pb-24 lg:grid-cols-[1.15fr_1fr] lg:gap-20 lg:pb-36`}>
        <div className="relative pb-[18%]">
          <Photo photo={PHOTOS.gardenSquare} sizes="(min-width: 1024px) 50vw, 100vw" className="aspect-[4/3] w-[88%]" />
          <Photo photo={PHOTOS.libraryTall} sizes="(min-width: 1024px) 26vw, 50vw" className="absolute bottom-0 right-0 aspect-square w-[48%] shadow-[0_0_0_10px_#fff]" />
        </div>
        <div>
          <h2 data-m="words" className={H2}><Rise text="Who we are" /></h2>
          <div className="mt-6 max-w-[52ch] space-y-5 text-lg leading-relaxed">
            <p data-m="rise">MMD Community Care supports adults with developmental disabilities across New Jersey.</p>
            <p data-m="rise">
              Care is personal. We work with each client and their family to build a plan around what that person actually
              needs and wants: the routine that works, the goals worth pushing for, and the independence worth protecting.
            </p>
            <p data-m="rise">
              Our team is made up of highly competent, compassionate and dedicated professionals, and we work to help every
              member of that team reach their full potential.
            </p>
          </div>
          <Link href="/mission" className="mm-link mt-8 inline-block text-lg">Our mission, vision and values</Link>
        </div>
      </section>

      <section className="bg-crest-mist">
        <div className={`${WRAP} grid gap-12 py-20 lg:grid-cols-[1fr_1.25fr] lg:gap-20 lg:py-32`}>
          <div>
            <h2 data-m="words" className={H2}><Rise text="Who comes through your door" /></h2>
            <p data-m="rise" className="mt-6 max-w-[42ch] text-lg leading-relaxed sm:text-xl">
              Every Direct Support Professional completes our full onboarding process before they work with a client.
            </p>
            <Photo photo={PHOTOS.team} sizes="(min-width: 1024px) 40vw, 100vw" className="mt-10 aspect-[4/3]" />
          </div>
          <VettingList className="content-start" />
        </div>
      </section>

      <section data-live="" className="mm-striped mm-dark">
        <div className={`${WRAP} grid items-center gap-14 py-20 lg:grid-cols-[1.35fr_1fr] lg:gap-20 lg:py-28`}>
          <div>
            <h2 data-m="words" className={H2}><Rise text="Where to find us" /></h2>
            <p data-m="rise" className="mt-7 flex gap-3.5 text-xl font-semibold leading-relaxed">
              <MapPin aria-hidden className="mt-1.5 h-5 w-5 shrink-0 text-crest-sun" />
              <span>{site.address.street}<br />{site.address.city}, {site.address.state} {site.address.zip}</span>
            </p>
            <p data-m="rise" className="mt-5 flex gap-3.5 text-lg leading-relaxed">
              <Clock aria-hidden className="mt-1 h-5 w-5 shrink-0 text-crest-sun" />
              <span>Walk-in hours for applications and paperwork: <strong className="text-crest-sun">{site.walkIn}</strong></span>
            </p>
          </div>
          <CountyMap className="mx-auto h-auto w-[min(70%,16rem)] lg:w-full lg:max-w-[20rem]" />
        </div>
      </section>

      <CTABanner photo={PHOTOS.albumTall} />
    </>
  );
}
