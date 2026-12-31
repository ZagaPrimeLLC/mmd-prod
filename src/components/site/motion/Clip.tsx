'use client';

import { useEffect, useRef, useState } from 'react';
import { useMotionOn } from './state';

/**
 * A silent clip laid over its own still picture. It downloads only when it is
 * close to the screen, plays only on screen, and stays a still for reduced
 * motion, data saver or a browser that will not play it.
 */
export default function Clip({ src, position = 'center top' }: { src: string; position?: string }) {
  const mark = useRef<HTMLSpanElement>(null);
  const ref = useRef<HTMLVideoElement>(null);
  const on = useMotionOn();
  const [near, setNear] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = mark.current;
    if (!el || !on || near) return;
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setNear(true); }, { rootMargin: '50% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [on, near]);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    // iPhones only start a clip by themselves when it is muted before it plays.
    v.muted = true;
    let visible = false;
    const sync = () => { if (on && visible && !document.hidden) v.play().catch(() => {}); else v.pause(); };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); }, { threshold: 0.05 });
    io.observe(v);
    document.addEventListener('visibilitychange', sync);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', sync); };
  }, [near, failed, on]);

  return (
    <span ref={mark} aria-hidden className="absolute inset-0 block">
      {near && !failed && (
        <video
          ref={ref}
          src={src}
          muted
          loop
          playsInline
          preload="auto"
          tabIndex={-1}
          disablePictureInPicture
          onPlaying={() => setPlaying(true)}
          onError={() => setFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${playing ? 'opacity-100' : 'opacity-0'}`}
          style={{ objectPosition: position }}
        />
      )}
    </span>
  );
}
