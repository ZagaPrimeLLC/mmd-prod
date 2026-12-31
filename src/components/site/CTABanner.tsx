import Link from 'next/link';
import { ArrowRight, Phone } from 'lucide-react';
import Photo from '@/components/site/motion/Photo';
import { Rise } from '@/components/site/motion/Words';
import { PHOTOS, type SitePhoto } from '@/lib/photos';
import { site } from '@/lib/site';

export default function CTABanner({ photo = PHOTOS.libraryTall }: { photo?: SitePhoto }) {
  return (
    <section data-live="" className="mm-striped mm-dark border-b border-white/15">
      <div className="mx-auto grid w-full max-w-[84rem] items-center gap-12 px-5 py-20 sm:px-8 md:grid-cols-[1.25fr_1fr] lg:gap-20 lg:px-12 lg:py-28">
        <div>
          <h2 data-m="words" className="text-[clamp(2.4rem,5.6vw,4.2rem)] font-extrabold !leading-[1.02]"><Rise text="Ready to get started?" /></h2>
          <p data-m="rise" className="mt-6 max-w-[42ch] text-lg leading-relaxed text-white/90 sm:text-xl">
            Book a free consultation to discuss how we can support your loved one.
          </p>
          <div data-m="rise" style={{ '--d': 1 } as React.CSSProperties} className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Link href="/contact?cta=cta-banner#book" className="mm-btn mm-sun">Book a consultation <ArrowRight aria-hidden className="mm-go h-5 w-5" /></Link>
            <a href={site.phoneHref} className="mm-btn mm-line"><Phone aria-hidden className="h-5 w-5" /> Call {site.phone}</a>
          </div>
        </div>
        <Photo photo={photo} shape="shield" sizes="(min-width: 768px) 38vw, 80vw" className="mx-auto aspect-[1/1.16] w-[min(100%,21rem)] md:w-full md:max-w-[27rem]" />
      </div>
    </section>
  );
}
