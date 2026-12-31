import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import LoopVideo from '@/components/site/motion/LoopVideo';
import { Rise } from '@/components/site/motion/Words';

/** One bright moment at breakfast. The film opens from the shape of the crest. */
export default function HomeHero() {
  return (
    <section data-scroll="top" className="relative lg:flex lg:min-h-[min(48rem,62vw,calc(100svh-5.5rem))] lg:items-center">
      <div className="mm-film">
        <div className="mm-film-in absolute inset-0">
          <picture>
            <source media="(min-width: 1024px)" srcSet="/video/hero-wide.webp" width={1920} height={1080} />
            {/* eslint-disable-next-line @next/next/no-img-element -- a different crop per screen, already compressed */}
            <img src="/video/hero-mobile.webp" width={960} height={720} fetchPriority="high" alt="A support worker smiling with a man over breakfast at a sunny kitchen table" />
          </picture>
          <LoopVideo src="/video/hero-mobile.mp4" wideSrc="/video/hero-wide.mp4" />
        </div>
        <div aria-hidden className="mm-film-wash hidden lg:block" />
      </div>

      <div className="mm-hero-words relative mx-auto w-full max-w-[84rem] px-5 pb-14 pt-6 sm:px-8 lg:px-12 lg:pb-28 lg:pt-10">
        <div className="lg:max-w-[38rem]">
          <p data-m="rise" className="font-bold text-crest-gold sm:text-lg">NJ DDD approved statewide provider</p>
          <h1 data-m="words" className="mt-3 text-[clamp(2.75rem,12vw,3.6rem)] font-extrabold !leading-[0.98] lg:max-w-[7.6em] lg:text-[clamp(3.5rem,5.6vw,5.4rem)]">
            <Rise text="Serving Adults With" /> <Rise text="Special Needs" from={3} className="text-crest-royal" />
          </h1>
          <p data-m="rise" style={{ '--d': 5 } as React.CSSProperties} className="mt-6 max-w-[36ch] text-lg leading-relaxed sm:text-xl lg:text-[1.35rem] lg:leading-relaxed">
            Community support, respite care and individual support for adults with disabilities, across the State of New Jersey.
          </p>
          <div data-m="rise" style={{ '--d': 7 } as React.CSSProperties} className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link href="/contact?cta=home-hero#book" className="mm-btn mm-sun">Book a consultation <ArrowRight aria-hidden className="mm-go h-5 w-5" /></Link>
            <Link href="/services" className="mm-btn mm-line bg-white/70">Our services</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
