import Photo from '@/components/site/motion/Photo';
import { Rise } from '@/components/site/motion/Words';
import type { SitePhoto } from '@/lib/photos';

/** The top of every inside page: words on the left, the photo hanging like a pennant. */
export default function PageHero({
  title, lead, photo, children,
}: {
  title: string;
  lead?: string;
  photo: SitePhoto;
  children?: React.ReactNode;
}) {
  return (
    <section className="relative bg-crest-mist lg:mb-20">
      <div className="mx-auto grid w-full max-w-[84rem] lg:grid-cols-[1fr_1.12fr] lg:gap-14 lg:px-12">
        <div className="order-2 px-5 pb-12 pt-9 sm:px-8 lg:order-1 lg:px-0 lg:py-20">
          <h1 data-m="words" className="text-[clamp(2.5rem,6.2vw,4.6rem)] font-extrabold !leading-[1]"><Rise text={title} /></h1>
          {lead && <p data-m="rise" style={{ '--d': 3 } as React.CSSProperties} className="mt-6 max-w-[46ch] text-lg leading-relaxed text-crest-ink/85 sm:text-xl">{lead}</p>}
          {children && <div data-m="rise" style={{ '--d': 5 } as React.CSSProperties} className="mt-8">{children}</div>}
        </div>
        <Photo
          photo={photo}
          shape="pennant"
          priority
          sizes="(min-width: 1024px) 52vw, 100vw"
          className="order-1 aspect-[1/0.8] w-full sm:aspect-[16/10] lg:order-2 lg:-mb-20 lg:aspect-auto lg:h-[calc(100%+5rem)] lg:min-h-[34rem] lg:[--point:4.5rem]"
        />
      </div>
    </section>
  );
}
