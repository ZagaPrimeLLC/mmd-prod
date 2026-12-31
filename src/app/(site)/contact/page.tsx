import type { Metadata } from 'next';
import { Phone, Mail, MapPin, Clock } from 'lucide-react';
import PageHero from '@/components/site/PageHero';
import { Rise } from '@/components/site/motion/Words';
import { PHOTOS } from '@/lib/photos';
import ContactForm from '@/components/site/ContactForm';
import BookingFlow from '@/components/site/BookingFlow';
import { site } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Contact us',
  description:
    'Book a free consultation with MMD Community Care, or call (732) 801-7683. Serving adults with special needs across New Jersey.',
  alternates: { canonical: '/contact' },
};

const H2 = 'text-[clamp(2rem,4.2vw,3rem)] font-extrabold';

export default function ContactPage() {
  return (
    <>
      <PageHero
        title="Book a free consultation"
        lead="Pick a time or leave your number, and we will call you. We talk through what you need on the phone, not in a form."
        photo={PHOTOS.breakfast}
      >
        <div className="flex flex-col gap-3 sm:flex-row">
          <a href="#book" className="mm-btn mm-sun">Pick a time</a>
          <a href={site.phoneHref} className="mm-btn mm-line"><Phone aria-hidden className="h-5 w-5" /> Call {site.phone}</a>
        </div>
      </PageHero>

      <section className="mx-auto grid w-full max-w-[84rem] gap-14 px-5 py-16 sm:px-8 lg:grid-cols-[1.5fr_1fr] lg:gap-20 lg:px-12 lg:py-24">
        <div className="space-y-16 lg:space-y-24">
          <div id="book">
            <h2 data-m="words" className={H2}><Rise text="Book a consultation" /></h2>
            <p className="mt-3 text-lg">Pick a time and we will call you to confirm it.</p>
            <div className="mt-7 rounded-[1.25rem] bg-white p-5 shadow-[0_30px_70px_-40px_rgb(19_28_79/60%),0_0_0_1px_#dbe8fb] sm:p-9">
              <BookingFlow />
            </div>
          </div>

          <div id="send-a-message">
            <h2 data-m="words" className={H2}><Rise text="Or ask us to call you" /></h2>
            <p className="mt-3 text-lg">Leave a phone number or an email address. That is all we need.</p>
            <div className="mt-7 rounded-[1.25rem] bg-white p-5 shadow-[0_30px_70px_-40px_rgb(19_28_79/60%),0_0_0_1px_#dbe8fb] sm:p-9">
              <ContactForm sourcePage="/contact" />
            </div>
          </div>
        </div>

        <aside>
          <div data-live="" className="mm-striped mm-dark rounded-[1.25rem] p-7 sm:p-9 lg:sticky lg:top-28">
            <h2 className="text-3xl font-bold">Speak to someone now</h2>
            <dl className="mt-7 space-y-6 text-lg">
              {[
                { icon: Phone, label: 'Phone', value: <a href={site.phoneHref} className="text-2xl font-bold text-crest-sun hover:underline">{site.phone}</a> },
                { icon: Mail, label: 'Email', value: <a href={`mailto:${site.email}`} className="break-all font-semibold hover:underline">{site.email}</a> },
                { icon: MapPin, label: 'Office', value: <>{site.address.street}<br />{site.address.city}, {site.address.state} {site.address.zip}</> },
                { icon: Clock, label: 'Walk-in hours for job applications', value: site.walkIn },
              ].map(({ icon: Icon, label, value }) => (
                <div key={label} className="flex gap-4">
                  <Icon aria-hidden className="mt-1 h-5 w-5 shrink-0 text-crest-sun" />
                  <div>
                    <dt className="text-base text-white/80">{label}</dt>
                    <dd className="leading-relaxed">{value}</dd>
                  </div>
                </div>
              ))}
            </dl>
          </div>
        </aside>
      </section>
    </>
  );
}
