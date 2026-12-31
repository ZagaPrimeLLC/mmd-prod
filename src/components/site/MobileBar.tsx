'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Phone } from 'lucide-react';
import { site } from '@/lib/site';

/**
 * Call and book, always under the thumb on a phone. It waits until the page's
 * own buttons have scrolled away, and steps aside for forms and the footer.
 */
export default function MobileBar() {
  const pathname = usePathname();
  const [up, setUp] = useState(false);
  const onForm = pathname.startsWith('/contact');

  useEffect(() => {
    if (onForm) return;
    const check = () => {
      const footer = document.querySelector('.mmd-site > footer')?.getBoundingClientRect().top ?? Infinity;
      const typing = Boolean(document.activeElement?.closest('form'));
      setUp(window.scrollY > window.innerHeight * 0.75 && footer > window.innerHeight * 0.85 && !typing);
    };
    check();
    window.addEventListener('scroll', check, { passive: true });
    document.addEventListener('focusin', check);
    document.addEventListener('focusout', check);
    return () => {
      window.removeEventListener('scroll', check);
      document.removeEventListener('focusin', check);
      document.removeEventListener('focusout', check);
    };
  }, [pathname, onForm]);

  const action = /^\/careers\/./.test(pathname)
    ? { href: '#apply', label: 'Apply now' }
    : pathname === '/careers'
      ? { href: '#openings', label: 'See open jobs' }
      : { href: '/contact?cta=phone-bar#book', label: 'Book a consultation' };

  return (
    <div className="mm-bar" data-up={up && !onForm}>
      <a href={site.phoneHref} className="mm-btn mm-ink !min-h-[3.1rem] !px-5"><Phone aria-hidden className="h-5 w-5" /> Call</a>
      <Link href={action.href} className="mm-btn mm-sun !min-h-[3.1rem] flex-1 !px-4">{action.label}</Link>
    </div>
  );
}
