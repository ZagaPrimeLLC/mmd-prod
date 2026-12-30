'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, ExternalLink, Info, Lightbulb, Loader2, NotebookPen, Pencil, X } from 'lucide-react';
import { addNote, archiveNote, confirmSystem } from '@/app/(dashboard)/dashboard/systems/actions';
import { FIELD, PRIMARY, SECONDARY } from '@/components/crm/form';
import { edgesOf, hostOf, initials, lines, mapOf, type Edge, type System } from '@/lib/crm/systems';

export type NoteView = { id: string; system_id: string; body: string; who: string; when: string };

/** The vendor's logo on a white tile, or its initials when there is none. */
export function SystemLogo({ s, className = '' }: { s: Pick<System, 'name' | 'logo' | 'color'>; className?: string }) {
  return (
    <span className={`block shrink-0 overflow-hidden rounded-lg bg-white ${className}`}>
      {s.logo
        // eslint-disable-next-line @next/next/no-img-element -- a small file, or a picture kept with the record
        ? <img src={s.logo} alt="" className="h-full w-full object-contain" />
        : <span className="grid h-full w-full place-items-center text-sm font-bold text-white" style={{ backgroundColor: s.color }}>{initials(s.name)}</span>}
    </span>
  );
}

export default function SystemsHub({ systems, notes, writes }: { systems: System[]; notes: NoteView[]; writes: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const edges = edgesOf(systems);
  const shown = systems.find((s) => s.id === open) ?? null;
  return (
    <>
      <HowItConnects systems={systems} edges={edges} onOpen={setOpen} />
      <section aria-labelledby="our-systems">
        <h2 id="our-systems" className="text-lg font-bold text-navy-deep">Where we sign in</h2>
        <p className="mt-0.5 text-sm text-slate-600">Press a picture to go straight to its sign in page. It opens in a new tab.</p>
        <ul className="mt-4 grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {systems.map((s) => (
            <Panel key={s.id} s={s} systems={systems} edges={edges} notes={notes.filter((n) => n.system_id === s.id).length} onOpen={() => setOpen(s.id)} />
          ))}
        </ul>
      </section>
      {shown && <Details key={shown.id} s={shown} systems={systems} edges={edges} notes={notes.filter((n) => n.system_id === shown.id)} writes={writes} onGo={setOpen} onClose={() => setOpen(null)} />}
    </>
  );
}

// ── The picture of how they connect ──

function HowItConnects({ systems, edges, onOpen }: { systems: System[]; edges: Edge[]; onOpen: (id: string) => void }) {
  const [at, setAt] = useState<{ id?: string; n?: number }>({});
  const map = mapOf(systems);
  const name = (id: string) => systems.find((s) => s.id === id)!;
  if (!map) return null;
  const lit = (e: Edge) => (at.n !== undefined ? e.n === at.n : at.id ? e.from === at.id || e.to === at.id : true);
  const near = (id: string) => (!at.id && at.n === undefined) || at.id === id || edges.some((e) => lit(e) && (e.from === id || e.to === id));
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;

  return (
    <section aria-labelledby="how-it-connects" className="overflow-hidden rounded-2xl bg-navy-deep text-white shadow-lg" onMouseLeave={() => setAt({})}>
      <div className="bg-[radial-gradient(circle_at_15%_0%,rgba(51,102,153,0.55),transparent_55%),radial-gradient(circle_at_95%_100%,rgba(251,191,36,0.14),transparent_45%)] p-5 sm:p-7">
        <h2 id="how-it-connects" className="text-lg font-bold">How it all connects</h2>
        <p className="mt-0.5 text-sm text-white/75"><span className="hidden lg:inline">Point at a system or a number to follow it. </span>Press a system for what we do there and its notes.</p>

        <div className="relative mx-auto mt-5 hidden max-w-5xl lg:block" style={{ aspectRatio: `${map.width} / ${map.height}` }}>
          <svg viewBox={`0 0 ${map.width} ${map.height}`} className="absolute inset-0 h-full w-full" aria-hidden="true">
            <defs>
              <marker id="sys-arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 10 5 0 10z" fill="#fbbf24" /></marker>
            </defs>
            {map.edges.map((e) => (
              <g key={e.n} className="transition-opacity duration-200" opacity={lit(e) ? 1 : 0.15}>
                <path d={e.d} fill="none" stroke="#fbbf24" strokeOpacity="0.35" strokeWidth="3" markerEnd="url(#sys-arrow)" />
                <path d={e.d} fill="none" stroke="#fbbf24" strokeWidth="3" strokeLinecap="round" className="mmd-flow" />
              </g>
            ))}
          </svg>
          {map.nodes.map((n) => {
            const s = name(n.id);
            return (
              <button key={n.id} type="button" onClick={() => onOpen(n.id)} onMouseEnter={() => setAt({ id: n.id })} onFocus={() => setAt({ id: n.id })} onBlur={() => setAt({})}
                className={`absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-1 rounded-xl border-b-4 bg-white px-3 shadow-xl transition duration-200 hover:scale-105 ${near(n.id) ? '' : 'opacity-40'}`}
                style={{ left: pct(n.x, map.width), top: pct(n.y, map.height), width: pct(map.box.w, map.width), height: pct(map.box.h, map.height), borderColor: s.color }}>
                <SystemLogo s={s} className="h-[56%] w-full !rounded-none" />
                <span className="max-w-full truncate text-xs font-bold text-navy-deep">{s.name}</span>
              </button>
            );
          })}
          {map.edges.map((e) => (
            <span key={e.n} aria-hidden="true" onMouseEnter={() => setAt({ n: e.n })}
              className={`absolute grid h-7 w-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-gold text-xs font-bold text-navy-deep ring-4 ring-navy-deep transition-opacity duration-200 ${lit(e) ? '' : 'opacity-20'}`}
              style={{ left: pct(e.mx, map.width), top: pct(e.my, map.height) }}>{e.n}</span>
          ))}
        </div>

        <ol className="mt-5 grid gap-2 lg:grid-cols-3">
          {edges.map((e) => (
            <li key={e.n} onMouseEnter={() => setAt({ n: e.n })} className={`flex gap-3 rounded-xl bg-white/[0.07] p-3 transition duration-200 ${lit(e) ? 'ring-1 ring-white/15' : 'opacity-40'}`}>
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gold text-xs font-bold text-navy-deep">{e.n}</span>
              <div className="min-w-0 text-sm">
                <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 font-semibold">
                  <End s={name(e.from)} onOpen={onOpen} />
                  <ArrowRight className="h-4 w-4 shrink-0 text-gold" aria-label="to" />
                  <End s={name(e.to)} onOpen={onOpen} />
                </p>
                <p className="mt-1.5 leading-snug text-white/80 lg:mt-0.5">{e.what}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** One end of a connection. The picture above is for wide screens, so smaller ones get the logo here. */
function End({ s, onOpen }: { s: System; onOpen: (id: string) => void }) {
  return (
    <button type="button" onClick={() => onOpen(s.id)} className="text-left underline decoration-white/30 underline-offset-4 hover:decoration-gold">
      <SystemLogo s={s} className="mb-1 h-9 w-24 p-1 lg:hidden" />{s.name}
    </button>
  );
}

// ── One panel for each system ──

function Panel({ s, systems, edges, notes, onOpen }: { s: System; systems: System[]; edges: Edge[]; notes: number; onOpen: () => void }) {
  const does = lines(s.does);
  const other = (id: string) => systems.find((x) => x.id === id)?.name ?? '';
  const joined = edges.filter((e) => e.from === s.id || e.to === s.id);
  return (
    <li className="group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition duration-300 focus-within:shadow-xl hover:-translate-y-1 hover:shadow-xl motion-reduce:transform-none">
      <a href={s.url} target="_blank" rel="noopener noreferrer" className="block" aria-label={`Open ${s.name} in a new tab`}>
        <span className="flex items-center gap-1.5 px-3 py-2" style={{ backgroundColor: s.color }} aria-hidden="true">
          <i className="h-2 w-2 rounded-full bg-white/50" /><i className="h-2 w-2 rounded-full bg-white/50" /><i className="h-2 w-2 rounded-full bg-white/50" />
          <span className="ml-2 min-w-0 flex-1 truncate rounded bg-white/20 px-2 py-0.5 text-[11px] font-medium text-white">{hostOf(s.url)}</span>
          <ExternalLink className="h-3.5 w-3.5 text-white" />
        </span>
        <span className="relative block aspect-[16/10] overflow-hidden border-b border-slate-200 bg-slate-100">
          {s.picture
            // eslint-disable-next-line @next/next/no-img-element -- a small file, or a picture kept with the record
            ? <img src={s.picture} alt="" className="h-full w-full object-cover object-top transition duration-500 group-hover:scale-105 motion-reduce:transform-none" />
            : (
              <span className="grid h-full w-full place-items-center" style={{ background: `linear-gradient(135deg, ${s.color}, #172554)` }}>
                <SystemLogo s={s} className="h-20 w-40 p-3 shadow-xl" />
              </span>
            )}
          {(does.length > 0 || joined.length > 0) && (
            <span className="absolute inset-0 hidden flex-col gap-2 overflow-hidden bg-navy-deep/95 p-4 text-left text-white opacity-0 transition duration-200 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:flex" aria-hidden="true">
              {does.length > 0 && <span className="text-[11px] font-bold uppercase tracking-wider text-gold">What we do here</span>}
              {does.slice(0, 3).map((d) => <span key={d} className="flex gap-2 text-[13px] leading-snug"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" /><span className="line-clamp-2">{d}</span></span>)}
              {joined.length > 0 && (
                <span className="mt-auto line-clamp-2 border-t border-white/15 pt-2 text-xs text-white/80">
                  {[['Gets from', joined.filter((e) => e.to === s.id).map((e) => other(e.from))] as const, ['Sends to', joined.filter((e) => e.from === s.id).map((e) => other(e.to))] as const]
                    .filter(([, who]) => who.length > 0).map(([way, who]) => `${way} ${[...new Set(who)].join(', ').replace(/, ([^,]*)$/, ' and $1')}.`).join(' ')}
                </span>
              )}
            </span>
          )}
        </span>
      </a>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center gap-3">
          <SystemLogo s={s} className="h-11 w-24 border border-slate-200 p-1.5" />
          <h3 className="min-w-0 break-words text-base font-bold text-navy-deep">{s.name}</h3>
        </div>
        <p className="mt-3 flex-1 text-sm leading-relaxed text-slate-700">{s.purpose}</p>
        {s.to_check && <p className="mt-2 text-xs font-medium text-gold-deep">Suggested wording, please check it.</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <a href={s.url} target="_blank" rel="noopener noreferrer" className={PRIMARY}>Open <ExternalLink className="h-4 w-4" /><span className="sr-only">{s.name} in a new tab</span></a>
          <button type="button" onClick={onOpen} className={SECONDARY}><NotebookPen className="h-3.5 w-3.5" /> Details and notes{notes > 0 && ` (${notes})`}<span className="sr-only">for {s.name}</span></button>
        </div>
      </div>
    </li>
  );
}

// ── Everything about one system, with its notes ──

function Details({ s, systems, edges, notes, writes, onGo, onClose }: { s: System; systems: System[]; edges: Edge[]; notes: NoteView[]; writes: boolean; onGo: (id: string) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { const d = box.current; if (d && !d.open) d.showModal(); }, []);
  const act = (run: () => Promise<{ ok: boolean; error?: string }>, done: string, after?: () => void) => start(async () => {
    setSaid(null);
    const r = await run();
    setSaid({ ok: r.ok, text: r.ok ? done : r.error ?? 'That did not work. Try again.' });
    if (r.ok) after?.();
  });
  const joined = edges.filter((e) => e.from === s.id || e.to === s.id);
  const does = lines(s.does); const tips = lines(s.tips);
  const H = 'text-xs font-bold uppercase tracking-wider text-steel';

  return (
    <dialog ref={box} onClose={onClose} onClick={(e) => { if (e.target === box.current) box.current?.close(); }} aria-labelledby="sys-name"
      className="mmd-sheet !m-0 !ml-auto h-dvh max-h-none w-full max-w-lg bg-white p-0 shadow-2xl backdrop:bg-navy-deep/60">
      <div className="flex min-h-full flex-col">
        <header className="border-t-[6px] px-5 pb-5 pt-4 sm:px-6" style={{ borderColor: s.color }}>
          <div className="flex items-start justify-between gap-3">
            <SystemLogo s={s} className="h-14 w-36 border border-slate-200 p-2" />
            <button type="button" onClick={() => box.current?.close()} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"><X className="h-5 w-5" /><span className="sr-only">Close</span></button>
          </div>
          <h2 id="sys-name" className="mt-3 break-words text-xl font-bold text-navy-deep">{s.name}</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-700">{s.purpose}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a href={s.url} target="_blank" rel="noopener noreferrer" className={PRIMARY}>Open {hostOf(s.url)} <ExternalLink className="h-4 w-4" /></a>
            {writes && <Link href={`/dashboard/systems/${s.id}`} className={SECONDARY}><Pencil className="h-3.5 w-3.5" /> Change</Link>}
          </div>
        </header>
        <div className="flex-1 space-y-6 border-t border-slate-100 px-5 py-5 sm:px-6">
          {s.to_check && (
            <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-950 ring-1 ring-amber-200">
              <p>This wording was worked out from how the agency works. Is it right?</p>
              {writes && <button type="button" disabled={pending} onClick={() => act(() => confirmSystem(s.id), 'Marked as right')} className={`mt-3 ${SECONDARY}`}><CheckCircle2 className="h-3.5 w-3.5" /> Yes, it is right</button>}
            </div>
          )}
          {does.length > 0 && <section><h3 className={H}>What we do here</h3><ul className="mt-2 space-y-2">{does.map((d) => <li key={d} className="flex gap-2.5 text-sm leading-relaxed text-slate-800"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />{d}</li>)}</ul></section>}
          {joined.length > 0 && (
            <section>
              <h3 className={H}>How it connects</h3>
              <ul className="mt-2 space-y-2">
                {joined.map((e) => {
                  const out = e.from === s.id; const o = systems.find((x) => x.id === (out ? e.to : e.from))!;
                  return (
                    <li key={e.n}>
                      <button type="button" onClick={() => onGo(o.id)} className="flex w-full items-center gap-3 rounded-xl border border-slate-200 p-3 text-left hover:border-slate-400 hover:bg-slate-50">
                        <SystemLogo s={o} className="h-9 w-20 p-1" />
                        <span className="min-w-0 text-sm"><span className="block font-semibold text-navy-deep">{out ? 'Sends to' : 'Gets from'} {o.name}</span><span className="block leading-snug text-slate-700">{e.what}</span></span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {tips.length > 0 && <section><h3 className={H}>Good to know</h3><ul className="mt-2 space-y-2">{tips.map((t) => <li key={t} className="flex gap-2.5 text-sm leading-relaxed text-slate-800"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-gold-deep" />{t}</li>)}</ul></section>}
          <section>
            <h3 className={H}>Team notes</h3>
            {writes && (
              <form className="mt-2" onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget; const fd = new FormData(f); act(() => addNote(s.id, fd), 'Note added', () => f.reset()); }}>
                <label htmlFor="sys-note" className="sr-only">Add a note about {s.name}</label>
                <textarea id="sys-note" name="body" rows={3} maxLength={1000} required placeholder="A step to remember, who to call, what changed" className={FIELD} />
                <p className="mt-1.5 flex gap-1.5 text-xs text-slate-700"><Info className="h-3.5 w-3.5 shrink-0" /> Keep passwords and client details out of the notes.</p>
                <button type="submit" disabled={pending} className={`mt-3 ${PRIMARY}`}>{pending && <Loader2 className="h-4 w-4 animate-spin" />}Add the note</button>
              </form>
            )}
            <p role="status" className={`mt-2 text-sm ${said?.ok ? 'text-emerald-700' : 'text-red-700'}`}>{said?.text}</p>
            <ul className="mt-2 space-y-3">
              {notes.map((n) => (
                <li key={n.id} className="rounded-xl bg-slate-50 p-3.5 ring-1 ring-slate-200">
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800">{n.body}</p>
                  <p className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"><span>{n.who}, {n.when}</span>
                    {writes && <button type="button" disabled={pending} onClick={() => act(() => archiveNote(n.id), 'Note put away')} className="font-semibold text-navy underline">Put away<span className="sr-only"> this note</span></button>}</p>
                </li>
              ))}
              {notes.length === 0 && <li className="text-sm text-slate-600">No notes yet.</li>}
            </ul>
          </section>
        </div>
      </div>
    </dialog>
  );
}
