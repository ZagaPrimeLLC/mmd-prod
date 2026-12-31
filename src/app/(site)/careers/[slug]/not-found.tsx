import Link from 'next/link';
import { site } from '@/lib/site';

export default function JobNotFound() {
  return (
    <section className="bg-white py-24">
      <div className="mx-auto max-w-xl px-5 text-center">
        <p className="text-sm font-bold uppercase tracking-widest text-crest-gold">Careers</p>
        <h1 className="mt-2 text-3xl font-bold text-crest-ink">This position is no longer open</h1>
        <p className="mt-4 leading-relaxed text-crest-ink/75">
          It may have been filled or closed. We hire across New Jersey all the time, so have a look at what is open now.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/careers#openings" className="rounded-lg bg-crest-sun px-6 py-3 font-bold text-crest-ink hover:bg-[#ffd641]">
            See open positions
          </Link>
          <a href={site.phoneHref} className="rounded-lg border-2 border-crest-ink px-6 py-3 font-semibold text-crest-ink hover:bg-crest-ink hover:text-white">
            Call {site.phone}
          </a>
        </div>
      </div>
    </section>
  );
}
