'use client';

import { useEffect } from 'react';
import { applyMotion, motionOn } from './state';

/**
 * Runs the public site's movement. It marks what should move and when; the
 * moving itself is in motion.css.
 *
 * Only things below the screen are held back for an entrance, so nothing a
 * visitor can already see ever disappears, and a page without this script is
 * simply the finished page.
 */
const CARD = 'main .grid > div[class*="rounded-[20px]"], main .grid > a[class*="rounded-[20px]"], main .grid > article[class*="rounded-[20px]"]';
const PANEL = 'main > section, main > aside, main > div > section';
const TEXT = [
  'main [data-enter]', 'main p', 'main dl > div', 'main details', 'main figcaption', 'main address', 'main h3',
  'main ol > li', 'main ul > li', 'main a[class*="inline-flex"]',
].join(', ');
/** Forms, long legal text and anything marked still keep still. */
const STILL = 'form, fieldset, [data-still], .mmd-photo, nav';

const clamp = (n: number) => Math.min(1, Math.max(0, n));
type Tracked = { mode: 'photo' | 'hero' | 'panel'; now: number | null };

function progress(el: HTMLElement, mode: Tracked['mode'], vh: number) {
  const r = el.getBoundingClientRect();
  if (mode === 'hero') return clamp(-r.top / Math.max(r.height, 1));
  if (mode === 'panel') return clamp((vh - r.top) / (vh * 0.4));
  return clamp((vh - r.top) / (vh + r.height));
}

/** Where an element comes among its siblings, so a row arrives one after another. */
function order(el: Element) {
  return el.parentElement ? Math.min(6, [...el.parentElement.children].indexOf(el)) : 0;
}

/**
 * Lifts a headline in word by word. The words are only stand-ins: the heading's
 * own text goes back as soon as they land.
 */
function riseWords(h: HTMLElement) {
  const nodes = [...h.childNodes];
  const text = h.textContent ?? '';
  if (!text.trim() || nodes.some((n) => n.nodeType !== Node.TEXT_NODE)) return false;
  const line = document.createElement('span');
  line.className = 'mmd-words';
  line.setAttribute('aria-hidden', 'true');
  const words = text.trim().split(/\s+/);
  words.forEach((w, i) => {
    const outer = document.createElement('span');
    const inner = document.createElement('span');
    inner.textContent = w;
    inner.style.setProperty('--i', String(i));
    outer.append(inner);
    line.append(outer, ' ');
  });
  const label = h.getAttribute('aria-label');
  if (!label) h.setAttribute('aria-label', text.trim());
  h.replaceChildren(line);
  const restore = () => {
    if (!line.isConnected || line.parentNode !== h) return;
    h.replaceChildren(...nodes);
    if (!label) h.removeAttribute('aria-label');
  };
  const delay = parseFloat(h.style.getPropertyValue('--mmd-delay')) || 0;
  setTimeout(restore, 1000 + delay + words.length * 45);
  return true;
}

export default function SiteMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>('.mmd-site');
    if (!root || !('IntersectionObserver' in window)) return;
    applyMotion();

    const land = (el: HTMLElement) => {
      if (el.dataset.m !== 'wait') return;
      if (!motionOn()) { delete el.dataset.m; return; }
      if (el.dataset.kind === 'head' && riseWords(el)) { delete el.dataset.m; return; }
      el.dataset.m = 'in';
    };
    // Everything above the bottom edge counts, so a jump down the page leaves no gaps.
    const enter = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        land(e.target as HTMLElement);
        enter.unobserve(e.target);
      }
    }, { rootMargin: '1000000px 0px -9% 0px' });
    const done = (e: AnimationEvent) => {
      const el = e.target as HTMLElement;
      if (el.dataset?.m === 'in' && e.animationName.startsWith('mmd-in-')) delete el.dataset.m;
    };
    root.addEventListener('animationend', done);

    const tracked = new Map<HTMLElement, Tracked>();
    const active = new Set<HTMLElement>();
    let frame = 0;
    const tick = () => {
      frame = 0;
      if (!motionOn()) return;
      const vh = window.innerHeight;
      let moving = false;
      const next = [...active].map((el) => ({ el, t: tracked.get(el)!, goal: progress(el, tracked.get(el)!.mode, vh) }));
      for (const { el, t, goal: raw } of next) {
        // A panel settles once and then stays put.
        const goal = t.mode === 'panel' ? Math.max(raw, t.now ?? 0) : raw;
        // Ease toward the goal, so a wheel click reads as a glide and not a jump.
        const p = t.now === null || Math.abs(goal - t.now) < 0.0008 ? goal : t.now + (goal - t.now) * 0.18;
        if (p !== goal) moving = true;
        if (p === t.now) continue;
        t.now = p;
        if (t.mode === 'panel' && p >= 1) {
          delete el.dataset.panel; el.style.removeProperty('--p');
          active.delete(el); tracked.delete(el); near.unobserve(el);
        } else el.style.setProperty('--p', p.toFixed(4));
      }
      if (moving) request();
    };
    const request = () => { if (!frame) frame = requestAnimationFrame(tick); };
    const near = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const el = e.target as HTMLElement;
        const t = tracked.get(el);
        if (!t) continue;
        if (t.mode !== 'panel') el.dataset.live = e.isIntersecting ? 'on' : '';
        if (e.isIntersecting) active.add(el);
        else { active.delete(el); if (t.mode !== 'panel') t.now = null; }
      }
      request();
    }, { rootMargin: '10% 0px' });

    const seen = new WeakSet<Element>();
    const scan = () => {
      const vh = window.innerHeight;
      const fresh = (sel: string) => [...root.querySelectorAll<HTMLElement>(sel)].filter((el) => !seen.has(el) && seen.add(el));
      const photos = fresh('.mmd-photo');
      const panels = fresh(PANEL);
      const cards = fresh(CARD);
      const heads = fresh('main h2');
      const texts = fresh(TEXT);
      const below = new Set([...photos, ...panels, ...cards, ...heads, ...texts].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.height > 0 && r.top >= vh;
      }));

      const wait = (el: HTMLElement, kind: string, delay: number) => {
        el.dataset.m = 'wait';
        el.dataset.kind = kind;
        el.style.setProperty('--mmd-delay', `${delay}ms`);
        enter.observe(el);
      };
      /** What sits in a card or group starts when that card or group does. */
      const base = (el: HTMLElement) =>
        parseFloat(el.parentElement?.closest<HTMLElement>('[data-kind="card"], [data-enter]')?.style.getPropertyValue('--mmd-delay') ?? '') || 0;

      for (const el of photos) {
        tracked.set(el, { mode: el.dataset.photo === 'hero' ? 'hero' : 'photo', now: null });
        near.observe(el);
        if (below.has(el) && el.dataset.photo !== 'hero') wait(el, 'photo', base(el));
      }
      for (const el of panels) {
        if (!below.has(el)) continue;
        el.dataset.panel = '';
        tracked.set(el, { mode: 'panel', now: null });
        near.observe(el);
      }
      for (const el of cards) if (below.has(el) && !el.closest('form')) wait(el, 'card', order(el) * 90);
      // A group that carries a headline brings its parts in one by one instead of as a block.
      const split = new Set(texts.filter((el) => el.hasAttribute('data-enter') && el.querySelector('h2, .mmd-photo')));
      for (const el of heads) if (below.has(el) && !el.closest(STILL)) wait(el, 'head', base(el));
      for (const el of texts) {
        if (!below.has(el) || split.has(el) || el.closest(STILL)) continue;
        const up = el.parentElement?.closest<HTMLElement>('[data-kind="text"], [data-kind="item"], [data-kind="head"]');
        if (up) continue;
        const own = parseFloat(el.style.getPropertyValue('--mmd-delay')) || order(el) * 70;
        wait(el, el.tagName === 'LI' && !el.hasAttribute('data-enter') ? 'item' : 'text', base(el) + own);
      }
      for (const el of tracked.keys()) if (!el.isConnected) { tracked.delete(el); active.delete(el); }
      request();
    };
    if (motionOn()) scan();

    // Pages change without a full load, so pick up what each new page brings.
    let queued = false;
    const later = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; if (motionOn()) scan(); });
    };
    const watch = new MutationObserver(later);
    watch.observe(root, { childList: true, subtree: true });

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const changed = () => { applyMotion(); later(); };
    mq.addEventListener('change', changed);
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request);
    return () => {
      enter.disconnect(); near.disconnect(); watch.disconnect();
      cancelAnimationFrame(frame);
      root.removeEventListener('animationend', done);
      mq.removeEventListener('change', changed);
      window.removeEventListener('scroll', request);
      window.removeEventListener('resize', request);
    };
  }, []);

  return null;
}
