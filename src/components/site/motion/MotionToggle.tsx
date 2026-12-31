'use client';

import { setPaused, useMotionOn, useReducedMotion } from './state';

/** Stops and starts everything that moves, as a plain text link in the footer. Not shown when the device already asks for no motion. */
export default function MotionToggle({ className = '' }: { className?: string }) {
  const on = useMotionOn();
  if (useReducedMotion()) return null;
  return (
    <button
      type="button"
      onClick={() => setPaused(on)}
      className={`py-1.5 ${className}`}
    >
      {on ? 'Pause motion' : 'Play motion'}
    </button>
  );
}
