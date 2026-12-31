'use client';
import { useEffect, useState } from 'react';
export default function Page() {
  const [q, setQ] = useState<URLSearchParams | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  useEffect(() => { const id = setTimeout(() => setQ(new URLSearchParams(location.search)), 2500); return () => clearTimeout(id); }, []);
  if (!q) return null;
  const w = Number(q.get('w') ?? 390), h = Number(q.get('h') ?? 844), s = Number(q.get('s') ?? 1);
  const ys = (q.get('y') ?? '0').split(',').map(Number);
  const press = q.get('press');
  return (
    <>
      <div aria-hidden style={{ display: 'flex', flexWrap: 'wrap', gap: 8, background: '#777', padding: 8 }}>
        {ys.map((y, i) => (
          <div key={i} style={{ width: w * s, height: h * s, overflow: 'hidden' }}>
            <iframe title={`frame ${i}`} src={(q.get('p') ?? '/').split('|')[i] ?? (q.get('p') ?? '/').split('|')[0]} width={w} height={h} style={{ border: 0, background: '#fff', transform: `scale(${s})`, transformOrigin: '0 0' }}
              onLoad={(e) => {
                const win = e.currentTarget.contentWindow!; let n = 0;
                if (press) setTimeout(() => { for (const b of win.document.querySelectorAll<HTMLElement>('button')) if (b.innerText.trim() === press || b.getAttribute('aria-label') === press) { b.click(); break; } }, 500);
                const go = () => { win.scrollTo(0, Math.min(y, (y * ++n) / 12)); if (n < 12) setTimeout(go, 60); }; setTimeout(go, 700);
                setTimeout(() => {
                  const d = win.document.documentElement;
                  const small = [...win.document.querySelectorAll<HTMLElement>('main a, main button, header a, header button')].filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 24; }).map((x) => x.innerText.trim().slice(0, 24));
                  const kb = Math.round((win.performance.getEntriesByType('resource') as PerformanceResourceTiming[]).reduce((t, r) => t + (r.encodedBodySize || 0), 0) / 1024);
                  setNotes((o) => [...o, `${win.location.pathname} y${y}: tall ${d.scrollHeight}, sideways ${d.scrollWidth - d.clientWidth}, motion ${d.dataset.motion ?? win.document.querySelector<HTMLElement>('[data-motion]')?.dataset.motion}, ${kb} KB, small targets: ${small.join(' / ') || 'none'}`]);
                }, 4500);
                setTimeout(() => {
                  const vs = [...win.document.querySelectorAll('video')].filter((v) => !v.paused);
                  const a = vs.map((v) => [performance.now(), v.currentTime, v.getVideoPlaybackQuality().droppedVideoFrames, v.getVideoPlaybackQuality().totalVideoFrames, 0]);
                  vs.forEach((v, i) => v.addEventListener('waiting', () => { a[i][4]++; }));
                  setTimeout(() => setNotes((o) => [...o, 'PLAY y' + y + ': ' + win.document.querySelectorAll('video').length + ' loaded, ' + vs.length + ' playing: ' + vs.map((v, i) => { const k = v.getVideoPlaybackQuality(); const t = (performance.now() - a[i][0]) / 1000; let d = v.currentTime - a[i][1]; if (d < 0) d += v.duration; return v.currentSrc.split('/clips/').pop()!.split('/').pop() + ' ' + (d / t).toFixed(2) + 'x drop ' + (k.droppedVideoFrames - a[i][2]) + '/' + (k.totalVideoFrames - a[i][3]) + ' stops ' + a[i][4] + (getComputedStyle(v).opacity === '1' ? '' : ' HIDDEN'); }).join(', ')]), 5000);
                }, 9000);
              }} />
          </div>
        ))}
      </div>
      <pre style={{ fontSize: 11 }}>{notes.join('\n')}</pre>
    </>
  );
}
