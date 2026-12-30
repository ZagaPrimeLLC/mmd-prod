'use client';

import { useState } from 'react';

/**
 * Charts for the Website analytics pages. Drawn by hand in SVG and HTML, so
 * nothing extra loads. The colors were checked for color blind readers and every
 * chart also gives its numbers in words or a table.
 */
export const COLORS = ['#2f5fd0', '#f47230', '#00b894', '#f2a600', '#ee7fac'];
const REST = '#94a3b8';

/** A round number at or above the largest value, that divides evenly into four. */
export function niceTop(max: number): number {
  if (max <= 4) return 4;
  const unit = 10 ** Math.floor(Math.log10(max));
  return [1, 1.2, 1.6, 2, 2.4, 3.2, 4, 6, 8, 10].map((m) => m * unit).find((t) => t >= max && t % 4 === 0) ?? Math.ceil(max / 4) * 4;
}

function AsTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="mt-3 text-xs">
      <summary className="cursor-pointer font-semibold text-slate-600 hover:text-navy">Show the numbers</summary>
      <div className="mt-2 max-h-56 overflow-auto rounded-lg border border-slate-200">
        <table className="w-full tabular-nums">
          <thead className="sticky top-0 bg-slate-50 text-left text-slate-600">
            <tr>{head.map((h, i) => <th key={h} scope="col" className={`px-3 py-1.5 font-semibold ${i ? 'text-right' : ''}`}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r[0]} className="border-t border-slate-100">
                {r.map((c, i) => <td key={i} className={`px-3 py-1.5 ${i ? 'text-right' : ''}`}>{typeof c === 'number' ? c.toLocaleString() : c}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

const Swatch = ({ color, line = false }: { color: string; line?: boolean }) => (
  <span aria-hidden className={line ? 'inline-block h-0.5 w-4 rounded' : 'inline-block h-2.5 w-2.5 shrink-0 rounded-sm'} style={{ background: color }} />
);

/** Visits and page views over time, with a readout that follows the pointer or the arrow keys. */
export function Trend({ points, unit }: { points: { label: string; visits: number; views: number }[]; unit: string }) {
  const [at, setAt] = useState<number | null>(null);
  const lines = [
    { key: 'views' as const, name: 'Pages viewed', color: COLORS[1] },
    { key: 'visits' as const, name: 'Visits', color: COLORS[0] },
  ];
  const top = niceTop(Math.max(0, ...points.map((p) => Math.max(p.views, p.visits))));
  const x = (i: number) => (points.length > 1 ? (i / (points.length - 1)) * 100 : 50);
  const y = (v: number) => 100 - (v / top) * 100;
  const path = (key: 'visits' | 'views') => points.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p[key])}`).join('');
  const shown = at === null ? null : points[at];
  const move = (n: number) => setAt((v) => Math.min(points.length - 1, Math.max(0, (v ?? points.length - 1) + n)));

  return (
    <div>
      <div className="mb-3 flex gap-4 text-xs text-slate-600">
        {[...lines].reverse().map((l) => <span key={l.key} className="flex items-center gap-1.5"><Swatch color={l.color} line /> {l.name}</span>)}
      </div>
      <div className="flex">
        <div className="relative h-52 w-10 shrink-0 text-[11px] tabular-nums text-slate-500" aria-hidden>
          {[0, 1, 2, 3, 4].map((i) => <span key={i} className="absolute right-2 -translate-y-1/2" style={{ top: `${100 - i * 25}%` }}>{((top * i) / 4).toLocaleString()}</span>)}
        </div>
        <div
          role="slider" tabIndex={0} aria-label={`Visits and pages viewed, by ${unit}`} aria-valuemin={0} aria-valuemax={points.length - 1} aria-valuenow={at ?? points.length - 1}
          aria-valuetext={shown ? `${shown.label}: ${shown.visits} visits, ${shown.views} pages viewed` : 'Use the arrow keys to read each point'}
          className="relative h-52 min-w-0 flex-1 cursor-crosshair rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-navy"
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            setAt(Math.min(points.length - 1, Math.max(0, Math.round(((e.clientX - box.left) / box.width) * (points.length - 1)))));
          }}
          onPointerLeave={() => setAt(null)}
          onBlur={() => setAt(null)}
          onKeyDown={(e) => {
            const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
            if (step) { e.preventDefault(); move(step); }
          }}
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
            {[0, 25, 50, 75, 100].map((g) => <line key={g} x1="0" x2="100" y1={g} y2={g} stroke={g === 100 ? '#cbd5e1' : '#e8edf3'} vectorEffect="non-scaling-stroke" />)}
            <path d={`${path('visits')}L${x(points.length - 1)} 100L${x(0)} 100Z`} fill={COLORS[0]} opacity="0.1" />
            {lines.map((l) => <path key={l.key} d={path(l.key)} fill="none" stroke={l.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />)}
          </svg>
          {shown && at !== null && (
            <>
              <span aria-hidden className="pointer-events-none absolute inset-y-0 w-px bg-slate-400" style={{ left: `${x(at)}%` }} />
              {lines.map((l) => (
                <span key={l.key} aria-hidden className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white" style={{ left: `${x(at)}%`, top: `${y(shown[l.key])}%`, background: l.color }} />
              ))}
              <div
                className={`pointer-events-none absolute top-0 z-10 w-max rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg ${x(at) > 50 ? '-translate-x-full' : ''}`}
                style={{ left: `calc(${x(at)}% ${x(at) > 50 ? '-' : '+'} 10px)` }}
              >
                <p className="font-semibold text-slate-600">{shown.label}</p>
                {[...lines].reverse().map((l) => (
                  <p key={l.key} className="mt-1 flex items-center gap-2 text-slate-600"><Swatch color={l.color} line /><strong className="text-sm text-navy-deep">{shown[l.key].toLocaleString()}</strong>{l.name.toLowerCase()}</p>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
      <div className="ml-10 mt-2 flex justify-between text-[11px] text-slate-500" aria-hidden>
        <span>{points[0]?.label}</span>
        {points.length > 6 && <span>{points[Math.floor((points.length - 1) / 2)].label}</span>}
        <span>{points.at(-1)?.label}</span>
      </div>
      <AsTable head={[unit === 'week' ? 'Week' : 'Day', 'Visits', 'Pages viewed']} rows={points.map((p) => [p.label, p.visits, p.views])} />
    </div>
  );
}

/** A ring for parts of a whole. Give the parts in a fixed order so each keeps its color. */
export function Donut({ parts, center }: { parts: { k: string; n: number }[]; center: string }) {
  const [on, setOn] = useState<string | null>(null);
  const total = parts.reduce((t, p) => t + p.n, 0);
  if (!total) return <p className="py-6 text-sm text-slate-500">Nothing counted in this period yet.</p>;
  const R = 42;
  const C = 2 * Math.PI * R;
  const slices = parts.reduce<{ k: string; n: number; color: string; share: number; from: number }[]>((all, p, i) => {
    const last = all.at(-1);
    return [...all, { ...p, color: COLORS[i] ?? REST, share: p.n / total, from: last ? last.from + last.share : 0 }];
  }, []);
  const gap = slices.filter((s) => s.n).length > 1 ? 1.6 : 0;
  const active = slices.find((s) => s.k === on);

  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="relative h-40 w-40 shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
          {slices.filter((s) => s.n).map((s) => (
            <circle
              key={s.k} cx="50" cy="50" r={R} fill="none" stroke={s.color} strokeWidth={on === s.k ? 15 : 12}
              strokeDasharray={`${Math.max(s.share * C - gap, 0.8)} ${C}`} strokeDashoffset={-s.from * C}
              opacity={on && on !== s.k ? 0.35 : 1} className="transition-all" onPointerEnter={() => setOn(s.k)} onPointerLeave={() => setOn(null)}
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center leading-tight">
          <span className="text-2xl font-bold text-navy-deep">{(active?.n ?? total).toLocaleString()}</span>
          <span className="mx-auto max-w-[5.5rem] text-[11px] text-slate-500">{active?.k.toLowerCase() ?? center}</span>
        </div>
      </div>
      <ul className="min-w-[11rem] flex-1 space-y-1 text-sm">
        {slices.map((s) => (
          <li key={s.k} onPointerEnter={() => setOn(s.k)} onPointerLeave={() => setOn(null)} className={`flex items-center gap-2 rounded px-1.5 py-1 ${on === s.k ? 'bg-slate-100' : ''}`}>
            <Swatch color={s.color} />
            <span className="min-w-0 flex-1 text-slate-700">{s.k}</span>
            <span className="tabular-nums text-slate-500">{s.n.toLocaleString()}</span>
            <strong className="w-10 text-right tabular-nums text-navy-deep">{Math.round(s.share * 100)}%</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One column per step: hours of the day, minutes, how far people scroll. */
export function Columns({ bars, head, ticks }: { bars: { label: string; n: number }[]; head: [string, string]; ticks: string[] }) {
  const top = niceTop(Math.max(0, ...bars.map((b) => b.n)));
  return (
    <div>
      <div className="flex">
        <div className="relative h-36 w-10 shrink-0 text-[11px] tabular-nums text-slate-500" aria-hidden>
          {[0, 2, 4].map((i) => <span key={i} className="absolute right-2 -translate-y-1/2" style={{ top: `${100 - i * 25}%` }}>{((top * i) / 4).toLocaleString()}</span>)}
        </div>
        <div className="relative h-36 min-w-0 flex-1">
          {[0, 50, 100].map((g) => <span key={g} aria-hidden className={`absolute inset-x-0 h-px ${g === 100 ? 'bg-slate-300' : 'bg-slate-200/70'}`} style={{ top: `${g}%` }} />)}
          <div className="absolute inset-0 flex">
            {bars.map((b, i) => (
              <div key={b.label} className="group relative flex h-full flex-1 items-end justify-center" role="img" aria-label={`${b.label}: ${b.n}`}>
                <span className="w-full max-w-[24px] rounded-t bg-[#2f5fd0] group-hover:bg-navy" style={{ height: `${(b.n / top) * 100}%`, marginInline: '1px' }} />
                <span className={`pointer-events-none absolute top-0 z-10 hidden w-max rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-600 shadow-lg group-hover:block ${i > bars.length / 2 ? 'right-1/2' : 'left-1/2'}`}>
                  <strong className="text-sm text-navy-deep">{b.n.toLocaleString()}</strong> {b.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="ml-10 mt-2 flex justify-between text-[11px] text-slate-500" aria-hidden>{ticks.map((t) => <span key={t}>{t}</span>)}</div>
      <AsTable head={head} rows={bars.map((b) => [b.label, b.n])} />
    </div>
  );
}
