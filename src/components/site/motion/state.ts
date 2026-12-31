'use client';

import { useSyncExternalStore } from 'react';

/**
 * One switch for all movement on the public site. It is off for anyone whose
 * device asks for reduced motion, and off once someone presses Pause motion.
 * The choice lasts for the visit and is never stored.
 */
const REDUCE = '(prefers-reduced-motion: reduce)';
const subscribers = new Set<() => void>();
let paused = false;

const reducedMotion = () => window.matchMedia(REDUCE).matches;
const isPaused = () => paused;
export const motionOn = () => !paused && !reducedMotion();

export function applyMotion() {
  const root = document.querySelector<HTMLElement>('.mmd-site');
  if (root) root.dataset.motion = motionOn() ? 'on' : 'off';
  subscribers.forEach((fn) => fn());
}

export function setPaused(value: boolean) {
  paused = value;
  applyMotion();
}

function subscribe(fn: () => void) {
  subscribers.add(fn);
  const mq = window.matchMedia(REDUCE);
  mq.addEventListener('change', fn);
  return () => { subscribers.delete(fn); mq.removeEventListener('change', fn); };
}

/** All false while the page is being built, so the first paint always matches. */
const off = () => false;
export const useMotionOn = () => useSyncExternalStore(subscribe, motionOn, off);
export const useMotionPaused = () => useSyncExternalStore(subscribe, isPaused, off);
export const useReducedMotion = () => useSyncExternalStore(subscribe, reducedMotion, off);
