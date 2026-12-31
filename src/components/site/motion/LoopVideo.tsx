'use client';

import { useEffect, useRef, useState } from 'react';
import { useMotionOn } from './state';

/**
 * A silent clip laid over its own still picture. It is fetched once the page has
 * loaded and it is close to the screen, and it plays only on screen. The still stays until enough of
 * the clip is here to play without a stop, then the clip starts from the still's own pose. Reduced
 * motion, data saver and a browser that will not play it keep the still.
 */
export default function LoopVideo({ src, wideSrc, className = '', position }: { src: string; wideSrc?: string; className?: string; position?: string }) {
  const mark = useRef<HTMLSpanElement>(null);
  const ref = useRef<HTMLVideoElement>(null);
  const on = useMotionOn();
  const [source, setSource] = useState<string | null>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (!on || source || !mark.current) return;
    const el = mark.current;
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const pick = () => setSource(wideSrc && window.matchMedia('(min-width: 1024px)').matches ? wideSrc : src);
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); pick(); } }, { rootMargin: '60% 0px' });
    const start = () => io.observe(el);
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
    return () => { io.disconnect(); window.removeEventListener('load', start); };
  }, [on, source, src, wideSrc]);

  // A turned tablet gets the other crop: back to the still at once, then the right clip fades in.
  useEffect(() => {
    if (!source || !wideSrc) return;
    const wide = window.matchMedia('(min-width: 1024px)');
    const swap = () => { setShown(false); setSource(wide.matches ? wideSrc : src); };
    wide.addEventListener('change', swap);
    return () => wide.removeEventListener('change', swap);
  }, [source, src, wideSrc]);

  useEffect(() => {
    const v = ref.current;
    if (!v || !source) return;
    // iPhones only start a clip by themselves when it is muted before it plays.
    v.muted = true;
    let visible = false;
    let begun = false;
    const show = () => setShown(true);
    const begin = () => {
      const got = v.buffered.length ? v.buffered.end(0) : 0;
      if (begun || !visible || !on || !v.duration || (v.readyState < 4 && got < Math.min(v.duration - 0.2, 6))) return;
      begun = true;
      if (v.currentTime < 0.1) return show();
      v.addEventListener('seeked', show, { once: true });
      v.currentTime = 0;
    };
    const steps = ['canplaythrough', 'progress', 'timeupdate'] as const;
    steps.forEach((s) => v.addEventListener(s, begin));
    const sync = () => { if (on && visible && !document.hidden) v.play().catch(() => {}); else v.pause(); };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); begin(); }, { threshold: 0.05 });
    io.observe(v);
    document.addEventListener('visibilitychange', sync);
    return () => {
      io.disconnect();
      v.removeEventListener('seeked', show);
      steps.forEach((s) => v.removeEventListener(s, begin));
      document.removeEventListener('visibilitychange', sync);
    };
  }, [source, on]);

  if (!source) return <span ref={mark} aria-hidden className="absolute inset-0 block" />;
  return (
    <video
      key={source}
      ref={ref}
      src={source}
      muted
      loop
      playsInline
      preload="auto"
      aria-hidden
      tabIndex={-1}
      disablePictureInPicture
      onError={() => setShown(false)}
      style={position ? { objectPosition: position } : undefined}
      className={`${className} transition-opacity duration-1000 ${shown ? 'opacity-100' : 'opacity-0'}`}
    />
  );
}
