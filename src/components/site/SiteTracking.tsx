'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { captureFirstTouch } from '@/lib/attribution';
import type { Area, Kind, SiteEvent } from '@/lib/analytics/events';
import { isPublicPath } from '@/lib/analytics/paths';
import { analyticsRetryDelay } from '@/lib/analytics/retry';
import { getVisitId } from '@/lib/analytics/session';

/**
 * Counts visits to the public site, never the CRM. No cookies and no other
 * company: events go to /api/t on this site in small batches, and in one last
 * batch when the tab is hidden. A browser that asks not to be tracked is not
 * counted at all. What each event may hold is in lib/analytics/events.ts.
 * Nothing here can hold up a page, a form or a link.
 */

const ENDPOINT = '/api/t';
const FLUSH_MS = 5_000;
const MAX_BATCH = 50;
const MAX_QUEUE = 200;
const ACTIVE_MS = 15_000;        // still counts as reading this long after the last movement
const MAX_SECONDS = 30 * 60;     // per page view

type View = { path: string; seen: Set<string>; seconds: number; sent: number; lastInput: number };

let queue: SiteEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let retryAt = 0;
const retried = new Set<string>();
let source: Record<string, string | boolean> | null = null;
let view: View | null = null;
let seq = 0;

function optedOut(): boolean {
  const n = navigator as Navigator & { globalPrivacyControl?: boolean };
  return n.globalPrivacyControl === true || n.doNotTrack === '1';
}

/** Where this visit came from: the other site's name and the link's campaign tags. */
function readSource() {
  const s: Record<string, string | boolean> = {};
  try {
    const ref = document.referrer ? new URL(document.referrer) : null;
    if (ref && ref.origin !== location.origin) s.host = ref.hostname;
  } catch { /* a referrer that is not an address */ }
  const params = new URLSearchParams(location.search);
  for (const k of ['source', 'medium', 'campaign']) {
    const v = params.get(`utm_${k}`);
    if (v) s[k] = v.slice(0, 80);
  }
  if (navigator.webdriver) s.automated = true;
  return s;
}

function schedule() {
  timer ??= setTimeout(() => flush(false), Math.max(FLUSH_MS, retryAt - Date.now()));
}

function flush(leaving: boolean) {
  if (timer) { clearTimeout(timer); timer = null; }
  if (!queue.length) return;
  if (!leaving && Date.now() < retryAt) return schedule();
  const batch = queue.slice(0, MAX_BATCH);
  queue = queue.slice(MAX_BATCH);
  const body = JSON.stringify({ source, events: batch });
  if (!(leaving && navigator.sendBeacon?.(ENDPOINT, new Blob([body], { type: 'application/json' })))) {
    const again = (delay: number | null) => {
      const keep = delay === null ? [] : batch.filter((e) => !retried.has(e.id));
      for (const e of batch) retried.delete(e.id);
      if (!keep.length) return;
      for (const e of keep) retried.add(e.id);
      retryAt = Date.now() + delay!;
      queue = [...keep, ...queue].slice(-MAX_QUEUE);
      schedule();
    };
    fetch(ENDPOINT, { method: 'POST', body, headers: { 'content-type': 'application/json' }, keepalive: true })
      .then((r) => { if (!r.ok) again(analyticsRetryDelay(r.status, r.headers.get('Retry-After'))); })
      .catch(() => again(FLUSH_MS));
  }
  if (queue.length) { if (leaving) flush(true); else schedule(); }
}

function emit(kind: Kind, more: { target?: string; area?: Area; n?: number } = {}) {
  if (!view || optedOut()) return;
  source ??= readSource();
  const visit = getVisitId();
  queue.push({ id: `${visit}.${Date.now().toString(36)}.${(seq++).toString(36)}`, visit, at: new Date().toISOString(), kind, path: view.path, ...more });
  if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
  if (queue.length >= 20) flush(false); else schedule();
}

function sendTime() {
  if (!view) return;
  const seconds = Math.min(view.seconds, MAX_SECONDS) - view.sent;
  if (seconds < 1) return;
  view.sent += seconds;
  emit('time', { n: seconds });
}

function once(key: string, send: () => void) {
  if (!view || view.seen.has(key)) return;
  view.seen.add(key);
  send();
}

function areaOf(el: Element): Area {
  if (el.closest('[data-area="chat"]')) return 'chat';
  if (el.closest('header')) return 'header';
  if (el.closest('footer')) return 'footer';
  return 'page';
}

function onClick(e: Event) {
  const el = (e.target as Element | null)?.closest?.('a, [data-cta]');
  if (!el) return;
  const area = areaOf(el);
  const href = el.getAttribute('href');
  if (!href) {
    const name = el.getAttribute('data-cta');
    if (name) emit('click', { target: name, area });
    return;
  }
  if (href.startsWith('tel:')) return emit('contact', { target: 'call', area });
  if (href.startsWith('mailto:')) return emit('contact', { target: 'email', area });
  if (/^https?:\/\/(wa\.me|[a-z.]*whatsapp\.com)\b/i.test(href)) return emit('contact', { target: 'whatsapp', area });
  let url: URL;
  try { url = new URL(href, location.href); } catch { return; }
  if (/\.(pdf|docx?|xlsx?|pptx?)$/i.test(url.pathname)) return emit('download', { target: url.pathname.split('/').pop(), area });
  if (url.origin !== location.origin) {
    if (/^https?:$/.test(url.protocol)) emit('outbound', { target: url.hostname, area });
    return;
  }
  // A link within the same page (skip to content) is not a visit to anywhere.
  if (isPublicPath(url.pathname) && !(url.hash && url.pathname === location.pathname)) emit('click', { target: url.pathname, area });
}

function wire() {
  const scope = new AbortController();
  const on = (target: EventTarget, type: string, fn: (e: Event) => void) =>
    target.addEventListener(type, fn, { signal: scope.signal, passive: true, capture: true });

  const active = () => { if (view) view.lastInput = Date.now(); };
  for (const t of ['pointerdown', 'keydown', 'scroll', 'mousemove']) on(document, t, active);
  const clock = setInterval(() => {
    if (view && document.visibilityState === 'visible' && Date.now() - view.lastInput < ACTIVE_MS) view.seconds++;
  }, 1000);

  on(document, 'click', onClick);
  on(document, 'focusin', (e) => {
    const form = (e.target as Element | null)?.closest?.('form');
    if (form) once('form', () => emit('form_start', { area: areaOf(form) }));
  });

  let measuring = false;
  on(document, 'scroll', () => {
    if (measuring) return;
    measuring = true;
    requestAnimationFrame(() => {
      measuring = false;
      const h = document.documentElement;
      const reached = ((h.scrollTop + h.clientHeight) / Math.max(h.scrollHeight, 1)) * 100;
      for (const mark of [25, 50, 75, 100]) if (reached >= mark - 1) once(`scroll${mark}`, () => emit('scroll', { n: mark }));
    });
  });

  const leave = () => { sendTime(); flush(true); };
  on(document, 'visibilitychange', () => { if (document.visibilityState === 'hidden') leave(); else active(); });
  on(window, 'pagehide', leave);
  return () => { scope.abort(); clearInterval(clock); };
}

export default function SiteTracking() {
  const pathname = usePathname();

  useEffect(() => { captureFirstTouch(); return wire(); }, []);

  useEffect(() => {
    if (!isPublicPath(pathname)) return;
    view = { path: pathname, seen: new Set(), seconds: 0, sent: 0, lastInput: Date.now() };
    emit('view');
    return () => { sendTime(); view = null; };
  }, [pathname]);

  return null;
}
