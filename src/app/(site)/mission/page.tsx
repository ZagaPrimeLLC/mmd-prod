import type { Metadata } from 'next';
import CTABanner from '@/components/site/CTABanner';
import PageHero from '@/components/site/PageHero';
import Photo from '@/components/site/motion/Photo';
import { LightUp, Rise } from '@/components/site/motion/Words';
import { PHOTOS } from '@/lib/photos';
import { values } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Mission and vision',
  description:
    'Why we do what we do. The mission of MMD Community Care is to improve the quality of life for our special needs clients daily.',
  alternates: { canonical: '/mission' },
};

const WRAP = 'mx-auto w-full max-w-[84rem] px-5 sm:px-8 lg:px-12';
const H2 = 'text-[clamp(2.3rem,5vw,3.9rem)] font-extrabold !leading-[1.03]';

export default function MissionPage() {
  return (
    <>
      <PageHero
        title="Why we do what we do"
        lead="We believe in treating our clients with compassion and respect."
        photo={PHOTOS.art}
      />

      <section className={`${WRAP} py-20 lg:py-36`}>
        <h2 className="text-xl font-bold text-crest-royal sm:text-2xl">Our mission</h2>
        <LightUp
          className="mt-5 max-w-[24ch] font-display text-[clamp(2.2rem,6.4vw,5.2rem)] font-bold leading-[1.06] tracking-[-0.025em]"
          text="The mission of MMD Community Care is to improve the quality of life for our special needs clients daily."
        />
      </section>

      <section className="bg-crest-mist">
        <div className={`${WRAP} grid items-center gap-12 py-20 lg:grid-cols-[0.8fr_1.2fr] lg:gap-24 lg:py-32`}>
          <Photo photo={PHOTOS.walkTall} shape="shield" sizes="(min-width: 1024px) 36vw, 80vw" className="mx-auto aspect-[1/1.16] w-[min(100%,23rem)] lg:w-full lg:max-w-[30rem]" />
          <div>
            <h2 data-m="words" className={H2}><Rise text="Our vision" /></h2>
            <p data-m="rise" className="mt-6 max-w-[50ch] text-xl leading-relaxed sm:text-2xl sm:leading-relaxed">
              We are committed to delivering the highest standards of care to our clients by ensuring that they live a
              fulfilled life. Fulfillment is instilled in our values of compassionate caring and teamwork.
            </p>
            <p data-m="rise" className="mt-8 max-w-[58ch] text-lg leading-relaxed text-crest-ink/85">
              We understand that individuals with special needs require a different kind of care, one that is based on
              understanding, patience, and empathy. That is why we are committed to providing compassionate care that is
              focused on our clients&apos; well-being, both physical and emotional.
            </p>
          </div>
        </div>
      </section>

      <section className={`${WRAP} grid gap-10 py-20 lg:grid-cols-[1fr_1.4fr] lg:gap-20 lg:py-32`}>
        <div>
          <div className="lg:sticky lg:top-28">
            <h2 data-m="words" className={H2}><Rise text="What we hold to" /></h2>
            <Photo photo={PHOTOS.team} sizes="(min-width: 1024px) 38vw, 100vw" className="mt-9 aspect-[4/3]" />
          </div>
        </div>
        <dl>
          {values.map(([name, detail]) => (
            <div key={name} data-m="rise" className="border-t-2 border-crest-ink/15 py-8 last:border-b-2 lg:py-10">
              <dt className="font-display text-[1.75rem] font-bold leading-tight tracking-tight sm:text-4xl">{name}</dt>
              <dd className="mt-3 max-w-[52ch] text-lg leading-relaxed text-crest-ink/85 sm:text-xl">{detail}</dd>
            </div>
          ))}
        </dl>
      </section>

      <CTABanner photo={PHOTOS.gardenSquare} />
    </>
  );
}
