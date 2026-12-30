'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Plus, X } from 'lucide-react';
import { archiveSystem, saveSystem } from '@/app/(dashboard)/dashboard/systems/actions';
import { FIELD, LABEL, PRIMARY, SECONDARY, Saved } from '@/components/crm/form';
import { COLORS, LOGO_MAX, MAX_LINKS, PICTURE_MAX, type System, type SystemLink } from '@/lib/crm/systems';

const TEST_COPY = process.env.NEXT_PUBLIC_MMD_TEST_COPY === '1';

/** Make a chosen picture small enough to keep with the record. It never leaves the browser at full size. */
async function shrink(file: File, w: number, h: number, max: number): Promise<string> {
  let img: ImageBitmap;
  try { img = await createImageBitmap(file); } catch { throw new Error('That picture could not be read. Choose a PNG or JPG.'); }
  for (const k of [1, 0.75, 0.5, 0.35]) {
    const r = Math.min(1, w / img.width, h / img.height) * k;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * r)); c.height = Math.max(1, Math.round(img.height * r));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    for (const q of [0.85, 0.65]) {
      const url = c.toDataURL('image/webp', q);
      if (url.length <= max) return url;
    }
  }
  throw new Error(TEST_COPY ? 'That picture is too large for the test copy.' : 'That picture is too large. Choose a smaller one.');
}

export default function SystemForm({ system, others }: { system: System | null; others: { id: string; name: string }[] }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [links, setLinks] = useState<(SystemLink & { key: number })[]>((system?.links ?? []).filter((l) => others.some((o) => o.id === l.to)).map((l, key) => ({ ...l, key })));
  const [logo, setLogo] = useState(system?.logo ?? '');
  const [picture, setPicture] = useState(system?.picture ?? '');
  const router = useRouter();
  const set = (key: number, v: Partial<SystemLink>) => setLinks((all) => all.map((l) => (l.key === key ? { ...l, ...v } : l)));

  async function pick(e: React.ChangeEvent<HTMLInputElement>, keep: (v: string) => void, w: number, h: number, max: number) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setResult(null);
    try { keep(await shrink(f, w, h, max)); } catch (err) { setResult({ ok: false, text: (err as Error).message }); }
  }

  return (
    <form className="space-y-5 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        fd.set('links', JSON.stringify(links.map(({ to, way, what }) => ({ to, way, what }))));
        fd.set('logo', logo); fd.set('picture', picture);
        setResult(null);
        start(async () => {
          const r = await saveSystem(system?.id ?? null, fd);
          if (!r.ok) setResult({ ok: false, text: r.error });
          else router.push('/dashboard/systems');
        });
      }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label htmlFor="s-name" className={LABEL}>Name</label><input id="s-name" name="name" required maxLength={80} defaultValue={system?.name} className={FIELD} /></div>
        <div><label htmlFor="s-url" className={LABEL}>Address of its sign in page</label><input id="s-url" name="url" type="url" required maxLength={1000} defaultValue={system?.url} placeholder="https://" className={FIELD} /></div>
        <div className="sm:col-span-2"><label htmlFor="s-purpose" className={LABEL}>What it is for, in one line</label><input id="s-purpose" name="purpose" required maxLength={200} defaultValue={system?.purpose} className={FIELD} /></div>
        <div><label htmlFor="s-does" className={LABEL}>What we do there (optional)</label><textarea id="s-does" name="does" rows={5} maxLength={2000} defaultValue={system?.does ?? ''} placeholder="One thing on each line" className={FIELD} /></div>
        <div><label htmlFor="s-tips" className={LABEL}>Good to know (optional)</label><textarea id="s-tips" name="tips" rows={5} maxLength={2000} defaultValue={system?.tips ?? ''} placeholder="One tip on each line" className={FIELD} /></div>
      </div>

      {others.length > 0 && (
        <fieldset>
          <legend className={LABEL}>How it connects (optional)</legend>
          <div className="mt-2 space-y-3">
            {links.map((l) => (
              <div key={l.key} className="grid gap-2 rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200 sm:grid-cols-[9rem_11rem_1fr_auto] sm:items-center">
                <select aria-label="Which way" value={l.way} onChange={(e) => set(l.key, { way: e.target.value as SystemLink['way'] })} className={`${FIELD} !mt-0`}><option value="out">Sends to</option><option value="in">Gets from</option></select>
                <select aria-label="Which system" value={l.to} onChange={(e) => set(l.key, { to: e.target.value })} className={`${FIELD} !mt-0`}>{others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
                <input aria-label="What goes across" value={l.what} onChange={(e) => set(l.key, { what: e.target.value })} required maxLength={120} placeholder="What goes across" className={`${FIELD} !mt-0`} />
                <button type="button" onClick={() => setLinks((all) => all.filter((x) => x.key !== l.key))} className="justify-self-end rounded-lg p-2 text-slate-600 hover:bg-white"><X className="h-4 w-4" /><span className="sr-only">Take this connection out</span></button>
              </div>
            ))}
            {links.length < MAX_LINKS && <button type="button" onClick={() => setLinks((all) => [...all, { key: Math.max(-1, ...all.map((l) => l.key)) + 1, to: others[0].id, way: 'out', what: '' }])} className={SECONDARY}><Plus className="h-3.5 w-3.5" /> Add a connection</button>}
          </div>
        </fieldset>
      )}

      <fieldset>
        <legend className={LABEL}>Color</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {COLORS.map((c) => (
            <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800 has-[:checked]:border-navy has-[:checked]:bg-sky-50">
              <input type="radio" name="color" value={c.key} defaultChecked={(system?.color ?? COLORS[0].key) === c.key} /><i className="h-4 w-4 rounded" style={{ backgroundColor: c.key }} aria-hidden="true" />{c.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Chooser id="s-logo" label="Logo (optional)" value={logo} onClear={() => setLogo('')} hint="From the company’s own site. Without one, its initials show."
          onPick={(e) => pick(e, setLogo, 420, 160, TEST_COPY ? 4000 : LOGO_MAX)} />
        <Chooser id="s-picture" label="Picture of its sign in page (optional)" value={picture} onClear={() => setPicture('')} disabled={TEST_COPY}
          hint={TEST_COPY ? 'This one cannot be added on the test copy. A small logo can.' : 'A screenshot taken before anyone signs in, so no client shows.'}
          onPick={(e) => pick(e, setPicture, 960, 600, PICTURE_MAX)} />
      </div>
      <p className="text-xs text-slate-700">Keep passwords and client details out of every box on this page.</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={PRIMARY}>{pending && <Loader2 className="h-4 w-4 animate-spin" />}{system ? 'Save' : 'Add the system'}</button>
        {system && (
          <button type="button" disabled={pending} className={SECONDARY} onClick={() => start(async () => {
            const r = await archiveSystem(system.id, !system.archived_at);
            if (r.ok) router.push('/dashboard/systems'); else setResult({ ok: false, text: r.error });
          })}>{system.archived_at ? 'Put back on the page' : 'Put away'}</button>
        )}
        <Saved result={result} />
      </div>
    </form>
  );
}

function Chooser({ id, label, hint, value, disabled, onPick, onClear }: { id: string; label: string; hint: string; value: string; disabled?: boolean; onPick: (e: React.ChangeEvent<HTMLInputElement>) => void; onClear: () => void }) {
  return (
    <div>
      <label htmlFor={id} className={LABEL}>{label}</label>
      {value && (
        <div className="mt-1.5 flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- a picture kept with the record */}
          <img src={value} alt="The one in use" className="h-16 max-w-[10rem] rounded border border-slate-200 bg-white object-contain p-1" />
          <button type="button" onClick={onClear} className="text-xs font-semibold text-navy underline">Take it out</button>
        </div>
      )}
      <input id={id} type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled} onChange={onPick} className={FIELD} />
      <p className="mt-1.5 text-xs text-slate-600">{hint}</p>
    </div>
  );
}
