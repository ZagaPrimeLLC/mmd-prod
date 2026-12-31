import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import Photo from '@/components/site/motion/Photo';
import { PHOTOS } from '@/lib/photos';
import { serviceDetail } from '@/lib/site';

const LOOK = {
  'individual-support': { photo: PHOTOS.boardgameTall, tone: 'bg-crest-royal text-white' },
  'respite-care': { photo: PHOTOS.albumTall, tone: 'bg-crest-sun text-crest-ink' },
  'community-support': { photo: PHOTOS.walkTall, tone: 'bg-crest-haze text-crest-ink' },
} as const;

/** The three services as large cards. Each slides over the one before it. */
export default function ServiceStack() {
  return (
    <div className="mm-stack space-y-5 lg:space-y-8">
      {serviceDetail.map((s, i) => {
        const { photo, tone } = LOOK[s.slug];
        return (
          <article key={s.slug} data-scroll="" style={{ '--i': i } as React.CSSProperties}>
            <div className={`mm-card-in grid overflow-hidden rounded-[1.6rem] shadow-[0_-14px_40px_-26px_rgb(19_28_79/60%)] lg:min-h-[min(34rem,74vh)] lg:grid-cols-[1.2fr_1fr] ${tone}`}>
              <div className="order-2 flex flex-col items-start p-6 sm:p-9 lg:order-1 lg:justify-center lg:p-14">
                <h3 className="text-[clamp(2rem,4.4vw,3.4rem)] font-extrabold">{s.name}</h3>
                <p className="mt-4 text-lg leading-relaxed sm:text-xl">{s.lead}</p>
                <ul className="mt-6 hidden flex-wrap gap-2.5 sm:flex">
                  {s.includes.map((x) => <li key={x} className="rounded-full border border-current px-4 py-1.5 font-semibold">{x}</li>)}
                </ul>
                <Link href={`/services#${s.slug}`} className={`mm-btn mt-6 sm:mt-9 ${i === 0 ? 'mm-sun' : 'mm-ink'}`}>
                  See {s.name.toLowerCase()} <ArrowRight aria-hidden className="mm-go h-5 w-5" />
                </Link>
              </div>
              <Photo photo={photo} shape="plain" sizes="(min-width: 1024px) 55vw, 100vw" className="order-1 aspect-[1/0.92] lg:order-2 lg:aspect-auto" />
            </div>
          </article>
        );
      })}
    </div>
  );
}
