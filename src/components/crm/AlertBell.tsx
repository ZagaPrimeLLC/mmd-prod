'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Bell, BadgeCheck, CalendarCheck, CalendarClock, SearchCheck, Clock, GraduationCap, Inbox, Route, UserCheck } from 'lucide-react';
import { markAlertsRead } from '@/app/(dashboard)/dashboard/alert-actions';
import { alertHref, alertTitle, type AlertKind, type TeamAlert } from '@/lib/crm/alerts';
import { ago } from '@/components/crm/ui';

const ICON: Record<AlertKind, typeof Bell> = {
  request: Inbox, booking: CalendarCheck, application: UserCheck, unanswered: Clock, license: BadgeCheck, course: GraduationCap, pack: Route, follow_up: CalendarClock, exclusion: SearchCheck,
};

/** What came in for this person. Looks again every minute, and when they come back to the tab. */
export default function AlertBell({ dark = false }: { dark?: boolean }) {
  const [alerts, setAlerts] = useState<TeamAlert[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/alerts', { cache: 'no-store' });
      setFailed(!res.ok);
      if (!res.ok) return;
      const body = await res.json() as { alerts: TeamAlert[]; unread: number };
      setAlerts(body.alerts);
      setUnread(body.unread);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    const look = () => { if (document.visibilityState === 'visible') void load(); };
    const first = setTimeout(look, 0);
    const every = setInterval(look, 60_000);
    document.addEventListener('visibilitychange', look);
    window.addEventListener('focus', look);
    return () => {
      clearTimeout(first);
      clearInterval(every);
      document.removeEventListener('visibilitychange', look);
      window.removeEventListener('focus', look);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key); };
  }, [open]);

  async function read(id: string | null) {
    setAlerts((all) => all.map((a) => (id === null || a.id === id) && !a.read_at ? { ...a, read_at: new Date().toISOString() } : a));
    setUnread((n) => (id === null ? 0 : Math.max(0, n - 1)));
    await markAlertsRead(id);
    await load();
  }

  return (
    <div ref={box} className="relative">
      <button
        ref={button}
        type="button"
        onClick={() => { setOpen((v) => !v); if (!open) void load(); }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unread ? `Alerts, ${unread} unread` : 'Alerts'}
        className={`relative grid h-10 w-10 place-items-center rounded-lg ${dark ? 'text-white/80 hover:bg-white/10 hover:text-white' : 'text-navy hover:bg-slate-100'}`}
      >
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute right-0 top-0 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      <span role="status" className="sr-only">{unread > 0 ? `${unread} unread ${unread === 1 ? 'alert' : 'alerts'}` : ''}</span>

      {open && (
        <div
          role="dialog"
          aria-label="Alerts"
          className={`absolute z-50 w-[21rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-xl ${dark ? 'left-full top-0 ml-4' : 'right-0 top-full mt-2'}`}
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
            <h2 className="text-sm font-bold text-navy-deep">Alerts</h2>
            {unread > 0 && (
              <button type="button" onClick={() => read(null)} className="text-xs font-semibold text-steel hover:text-navy">Mark all read</button>
            )}
          </div>
          {alerts.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-slate-500">{failed ? 'Alerts could not be loaded. Trying again shortly.' : 'Nothing yet. New requests show here.'}</p>
          ) : (
            <ul className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto">
              {alerts.map((a) => {
                const Icon = ICON[a.kind];
                return (
                  <li key={a.id}>
                    <Link
                      href={alertHref(a.kind, a.about)}
                      onClick={() => { setOpen(false); if (!a.read_at) void read(a.id); }}
                      className={`flex items-start gap-3 px-4 py-3 hover:bg-slate-50 ${a.read_at ? '' : 'bg-sky-50/60'}`}
                    >
                      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${a.kind === 'unanswered' ? 'text-red-600' : 'text-steel'}`} />
                      <span className="min-w-0 flex-1">
                        <span className={`block text-sm ${a.read_at ? 'text-slate-700' : 'font-semibold text-navy-deep'}`}>{alertTitle(a.kind, a.n)}</span>
                        <span className="mt-0.5 block text-xs text-slate-500">{ago(a.created_at)}</span>
                      </span>
                      {!a.read_at && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-red-600"><span className="sr-only">Unread</span></span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
