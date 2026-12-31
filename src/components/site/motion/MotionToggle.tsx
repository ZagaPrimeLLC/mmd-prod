'use client';

import { Pause, Play } from 'lucide-react';
import { setPaused, useMotionOn, useReducedMotion } from './state';

/** Stops and starts everything that moves. Not shown when the device already asks for no motion. */
export default function MotionToggle({ className = '' }: { className?: string }) {
  const on = useMotionOn();
  if (useReducedMotion()) return null;
  return (
    <button
      type="button"
      onClick={() => setPaused(on)}
      className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold ${className}`}
    >
      {on ? <Pause aria-hidden className="h-4 w-4" /> : <Play aria-hidden className="h-4 w-4" />}
      {on ? 'Pause motion' : 'Play motion'}
    </button>
  );
}
