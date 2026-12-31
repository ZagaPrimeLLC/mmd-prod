'use client';

import { useEffect, useRef, useState } from 'react';
import { useMotionOn } from './state';

/**
 * A silent clip laid over its own still picture. It is fetched once the page has
 * loaded and it is close to the screen, plays only on screen, and stays a still for reduced motion,
 * data saver or a browser that will not play it.
 */
export default function LoopVideo({ src, wideSrc, className = '', position }: { src: string; wideSrc?: string; className?: string; position?: string }) {
  const mark = useRef<HTMLSpanElement>(null);
  const ref = useRef<HTMLVideoElement>(null);
  const on = useMotionOn();
  const [source, setSource] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);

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

  useEffect(() => {
    const v = ref.current;
    if (!v || !source) return;
    // iPhones only start a clip by themselves when it is muted before it plays.
    v.muted = true;
    let visible = false;
    const sync = () => { if (on && visible && !document.hidden) v.play().catch(() => {}); else v.pause(); };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); }, { threshold: 0.05 });
    io.observe(v);
    document.addEventListener('visibilitychange', sync);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', sync); };
  }, [source, on]);

  if (!source) return <span ref={mark} aria-hidden className="absolute inset-0 block" />;
  return (
    <video
      ref={ref}
      src={source}
      muted
      loop
      playsInline
      preload="auto"
      aria-hidden
      tabIndex={-1}
      disablePictureInPicture
      onPlaying={() => setPlaying(true)}
      onError={() => setPlaying(false)}
      style={position ? { objectPosition: position } : undefined}
      className={`${className} transition-opacity duration-700 ${playing ? 'opacity-100' : 'opacity-0'}`}
    />
  );
}
