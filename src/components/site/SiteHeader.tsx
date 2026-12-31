'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Phone } from 'lucide-react';
import { site } from '@/lib/site';

const nav = [
  { href: '/services', label: 'Services' },
  { href: '/about', label: 'About' },
  { href: '/mission', label: 'Mission' },
  { href: '/careers', label: 'Careers' },
  { href: '/contact', label: 'Contact' },
];

export default function SiteHeader() {
  const pathname = usePathname();
  // Remembering where the menu was opened closes it as soon as the page changes.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const [tucked, setTucked] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const open = openOn === pathname;

  // The header steps aside on the way down and comes back on the way up.
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 8) return;
      setTucked(y > last && y > 260);
      last = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpenOn(null);
      toggle.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.documentElement.style.overflow = '';
    };
  }, [open]);

  const current = (href: string) => (pathname === href || pathname.startsWith(`${href}/`) ? 'page' : undefined);

  return (
    <header className="mm-header" data-tucked={tucked && !open}>
      <div className="mx-auto flex w-full max-w-[84rem] items-center justify-between gap-4 px-4 py-2 sm:px-8 lg:px-12">
        <Link href="/" className="flex min-w-0 items-center gap-2 sm:gap-3">
          <Image src={site.logo} alt="" width={616} height={484} priority sizes="96px" className="h-14 w-auto lg:h-[4.25rem]" />
          <span className="font-display text-[1.05rem] font-extrabold leading-[1.05] tracking-tight sm:text-xl">
            MMD <br className="sm:hidden" />Community Care
          </span>
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-7 lg:flex xl:gap-9">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} aria-current={current(n.href)} className="mm-nav-link">{n.label}</Link>
          ))}
        </nav>

        <div className="flex items-center gap-2 sm:gap-4">
          <a href={site.phoneHref} className="hidden min-h-11 items-center gap-2 font-bold hover:text-crest-royal xl:inline-flex">
            <Phone aria-hidden className="h-4 w-4" /> {site.phone}
          </a>
          <Link href="/contact?cta=header#book" className="mm-btn mm-sun !hidden !min-h-[3rem] !px-5 !text-base lg:!inline-flex">
            Book a consultation
          </Link>
          <button
            ref={toggle}
            type="button"
            onClick={() => setOpenOn(open ? null : pathname)}
            aria-expanded={open}
            aria-controls="site-menu"
            className="inline-flex min-h-12 items-center gap-3 rounded-xl px-3 font-bold lg:hidden"
          >
            {open ? 'Close' : 'Menu'}
            <span aria-hidden className="relative block h-3.5 w-6">
              <span className={`absolute left-0 h-[3px] w-6 rounded bg-crest-royal transition-transform duration-300 ${open ? 'top-[6px] rotate-45' : 'top-0'}`} />
              <span className={`absolute left-0 h-[3px] w-6 rounded bg-crest-royal transition-transform duration-300 ${open ? 'top-[6px] -rotate-45' : 'top-[11px]'}`} />
            </span>
          </button>
        </div>
      </div>

      {open && (
        <nav id="site-menu" aria-label="Main" className="mm-dark absolute inset-x-0 top-full h-[calc(100dvh-4.5rem)] overflow-y-auto px-5 pb-10 pt-4 lg:hidden">
          <div className="mm-menu">
            {[{ href: '/', label: 'Home' }, ...nav].map((n, i) => (
              <Link
                key={n.href}
                href={n.href}
                onClick={() => setOpenOn(null)}
                aria-current={n.href === '/' ? (pathname === '/' ? 'page' : undefined) : current(n.href)}
                className="flex items-center justify-between border-b border-white/15 py-3.5 font-display text-[1.9rem] font-bold leading-tight aria-[current]:text-crest-sun"
                style={{ '--i': i } as React.CSSProperties}
              >
                {n.label} <ArrowRight aria-hidden className="h-6 w-6 text-crest-sun" />
              </Link>
            ))}
            <div className="mt-7 grid gap-3" style={{ '--i': 7 } as React.CSSProperties}>
              <Link href="/contact?cta=menu#book" onClick={() => setOpenOn(null)} className="mm-btn mm-sun">Book a consultation</Link>
              <a href={site.phoneHref} className="mm-btn mm-line"><Phone aria-hidden className="h-5 w-5" /> Call {site.phone}</a>
              <Link href="/contact/testimonials" onClick={() => setOpenOn(null)} className="mt-2 py-2 text-center font-semibold underline underline-offset-4">Share your experience</Link>
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}
