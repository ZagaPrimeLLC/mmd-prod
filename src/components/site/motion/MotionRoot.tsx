'use client';

import { useEffect } from 'react';
import { applyMotion, motionOn } from './state';

/**
 * Runs the public site's movement. It only measures; site.css does the moving.
 *
 *   data-m        gets data-in the first time it scrolls into view
 *   data-live     loops inside it run only while it is on screen
 *   data-scroll   gets --p (0 to 1) as it travels up the screen, and --pc (-1 to 1)
 *                 "top"  how far a hero has been scrolled away
 *                 "read" how far down a passage someone has read
 *                 "line" how far a line beside a list has been drawn
 */
type Tracked = { el: HTMLElement; mode: string; now: number | null };

const clamp = (n: number) => Math.min(1, Math.max(0, n));

function progress(el: HTMLElement, mode: string, vh: number) {
  const r = el.getBoundingClientRect();
  if (mode === 'top') return clamp(-r.top / Math.max(r.height, 1));
  if (mode === 'read') return clamp((vh * 0.86 - r.top) / (r.height + vh * 0.38));
  if (mode === 'line') return clamp((vh * 0.68 - r.top) / Math.max(r.height, 1));
  return clamp((vh - r.top) / (vh + r.height));
}

export default function MotionRoot() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>('.mmd-site');
    if (!root || !('IntersectionObserver' in window)) return;
    (window as Window & { mmdMotion?: boolean }).mmdMotion = true;
    applyMotion();

    const reveal = new IntersectionObserver((entries) => {
      for (const e of entries) {
        // Anything already above the screen is shown too, so a jump down the page leaves no gaps.
        if (!e.isIntersecting && e.boundingClientRect.top > 0) continue;
        (e.target as HTMLElement).dataset.in = '';
        reveal.unobserve(e.target);
      }
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.01 });

    const tracked = new Map<Element, Tracked>();
    const active = new Set<Tracked>();
    let frame = 0;

    const tick = () => {
      frame = 0;
      if (!motionOn()) return;
      const vh = window.innerHeight;
      let moving = false;
      const next = [...active].map((t) => ({ t, goal: progress(t.el, t.mode, vh) }));
      for (const { t, goal } of next) {
        // Ease toward the goal, so a wheel click reads as a glide and not a jump.
        const p = t.now === null || Math.abs(goal - t.now) < 0.0006 ? goal : t.now + (goal - t.now) * 0.16;
        if (p !== goal) moving = true;
        if (p === t.now) continue;
        t.now = p;
        t.el.style.setProperty('--p', p.toFixed(4));
        t.el.style.setProperty('--pc', (p * 2 - 1).toFixed(4));
      }
      if (moving) request();
    };
    const request = () => { if (!frame) frame = requestAnimationFrame(tick); };

    const near = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const el = e.target as HTMLElement;
        if (el.hasAttribute('data-live')) el.dataset.live = e.isIntersecting ? 'on' : '';
        const t = tracked.get(el);
        if (!t) continue;
        if (e.isIntersecting) active.add(t);
        else { active.delete(t); t.now = null; }
      }
      request();
    }, { rootMargin: '15% 0px' });

    const seen = new WeakSet<Element>();
    const scan = () => {
      for (const el of root.querySelectorAll<HTMLElement>('[data-m], [data-scroll], [data-live]')) {
        if (seen.has(el)) continue;
        seen.add(el);
        if (el.hasAttribute('data-m')) reveal.observe(el);
        if (el.dataset.scroll !== undefined) tracked.set(el, { el, mode: el.dataset.scroll, now: null });
        if (el.dataset.scroll !== undefined || el.hasAttribute('data-live')) near.observe(el);
      }
      for (const [el, t] of tracked) if (!el.isConnected) { tracked.delete(el); active.delete(t); }
    };
    scan();

    // Pages change without a full load, so pick up what each new page brings.
    let queued = false;
    const watch = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; scan(); });
    });
    watch.observe(root, { childList: true, subtree: true });

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const changed = () => { applyMotion(); request(); };
    mq.addEventListener('change', changed);
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request);
    return () => {
      reveal.disconnect(); near.disconnect(); watch.disconnect();
      cancelAnimationFrame(frame);
      mq.removeEventListener('change', changed);
      window.removeEventListener('scroll', request);
      window.removeEventListener('resize', request);
    };
  }, []);

  return null;
}

/**
 * Turns movement on before the first paint, so nothing flashes. If the page's
 * own code never arrives, everything is shown after three seconds.
 */
export const MOTION_BOOT = `(function(r){if(!r||matchMedia('(prefers-reduced-motion: reduce)').matches)return;r.dataset.motion='on';setTimeout(function(){if(!window.mmdMotion)r.dataset.motion='off'},3000)})(document.currentScript.parentElement)`;
