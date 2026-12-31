import type { Metadata } from 'next';
import { Atkinson_Hyperlegible_Next, Bricolage_Grotesque } from 'next/font/google';
import SiteHeader from '@/components/site/SiteHeader';
import SiteFooter from '@/components/site/SiteFooter';
import ChatAssistant from '@/components/site/ChatAssistant';
import SiteTracking from '@/components/site/SiteTracking';
import MobileBar from '@/components/site/MobileBar';
import MotionRoot, { MOTION_BOOT } from '@/components/site/motion/MotionRoot';
import { site } from '@/lib/site';
import './site.css';

const display = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-display', display: 'swap' });
// Drawn by the Braille Institute so that letters are hard to mix up with low vision.
const body = Atkinson_Hyperlegible_Next({ subsets: ['latin'], variable: '--font-body', display: 'swap' });

export const metadata: Metadata = {
  openGraph: {
    siteName: site.name, type: 'website', locale: 'en_US',
    images: [{ url: '/brand/social-card.jpg', width: 1200, height: 630, alt: `${site.name}. ${site.tagline}` }],
  },
  twitter: { card: 'summary_large_image' },
};

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`mmd-site ${display.variable} ${body.variable}`} suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: MOTION_BOOT }} />
      <a href="#main" className="mmd-skip">
        Skip to main content
      </a>
      <SiteHeader />
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      <SiteFooter />
      <MobileBar />
      <ChatAssistant />
      <MotionRoot />
      <SiteTracking />
    </div>
  );
}
