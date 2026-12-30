/**
 * What the public site counts, and nothing else. The tracker, /api/t and
 * proj_mmd.record_site_events all follow this list, so change them together.
 * Counts are anonymous: no name, no address, no cookie, and never anything a
 * visitor types into a form or picks in the chat.
 */
export const KINDS = [
  'view',       // a public page opened
  'click',      // a link or marked button used; target is where it goes, area is where on the page it sits
  'contact',    // a phone, email or WhatsApp link tapped; target is call, email or whatsapp
  'form_start', // the first touch of a form on a page; never what was typed
  'scroll',     // n is 25, 50, 75 or 100, once each per page view
  'time',       // n is seconds with the page on screen and the visitor active
  'outbound',   // a link to another site; target is the site name only
  'download',   // a document opened; target is the file name
] as const;
export type Kind = (typeof KINDS)[number];

export const AREAS = ['header', 'page', 'footer', 'chat'] as const;
export type Area = (typeof AREAS)[number];

export type SiteEvent = {
  id: string; visit: string; at: string; kind: Kind; path: string;
  target?: string; area?: Area; n?: number;
};

export const VISIT_IDLE_MINUTES = 30;

const HOST = /^[a-z0-9.-]{1,120}$/;
const FILE = /^[A-Za-z0-9._ -]{1,80}$/;
const TAG = /^[A-Za-z0-9 ._+-]{1,80}$/;

/** A site name such as google.com. Anything else is dropped. */
export const cleanHost = (v: unknown) => (typeof v === 'string' && HOST.test(v.toLowerCase()) ? v.toLowerCase().replace(/^www\./, '') : null);
export const cleanFile = (v: unknown) => (typeof v === 'string' && FILE.test(v) ? v : null);

/** A campaign tag. An email address or a long number is not a campaign, so it is dropped. */
export function cleanTag(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return TAG.test(s) && !/\d{6,}/.test(s.replace(/[ .+-]/g, '')) ? s : null;
}
