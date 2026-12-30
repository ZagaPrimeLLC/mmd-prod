/**
 * Report periods in office time (America/New_York): a run of whole days ending
 * today. The comparison is the same number of days just before it.
 */
export const TZ = 'America/New_York';

export const RANGES = { '7d': 'Last 7 days', '28d': 'Last 28 days', '90d': 'Last 90 days', '365d': 'Last 12 months' } as const;
export type RangeKey = keyof typeof RANGES;
export const RANGE_KEYS = Object.keys(RANGES) as RangeKey[];

export type Range = { key: RangeKey; days: number; from: string; to: string };

/** Today's date in office time, as yyyy-mm-dd. */
export function todayYmd(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function parseRange(key: string | undefined, now = new Date()): Range {
  const k = RANGE_KEYS.includes(key as RangeKey) ? (key as RangeKey) : '28d';
  const days = Number.parseInt(k, 10);
  const to = todayYmd(now);
  return { key: k, days, from: addDays(to, -(days - 1)), to };
}

export function shortDay(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export type Point = { label: string; visits: number; views: number };

/** One point per day, or per week once a period is too long for daily points to read. */
export function series(range: Range, days: { day: string; visits: number; views: number }[]): Point[] {
  const by = new Map(days.map((d) => [d.day, d]));
  const step = range.days > 90 ? 7 : 1;
  const out: Point[] = [];
  // Whole weeks counted back from today, so the last point is never a stub.
  const first = range.days % step;
  for (let i = first; i < range.days; i += step) {
    const point = { label: '', visits: 0, views: 0 };
    for (let j = i; j < i + step; j++) {
      const d = by.get(addDays(range.from, j));
      point.visits += d?.visits ?? 0;
      point.views += d?.views ?? 0;
    }
    point.label = step === 1 ? shortDay(addDays(range.from, i)) : `Week of ${shortDay(addDays(range.from, i))}`;
    out.push(point);
  }
  return out;
}

export function pct(part: number, whole: number): string {
  return whole ? `${Math.round((part / whole) * 100)}%` : '0%';
}

export function delta(now: number, prev: number): { text: string; dir: 'up' | 'down' | 'flat' } {
  if (!prev) return { text: now ? 'nothing to compare with yet' : 'no change', dir: 'flat' };
  const change = Math.round(((now - prev) / prev) * 100);
  if (!change) return { text: 'no change', dir: 'flat' };
  return { text: `${Math.abs(change)}% ${change > 0 ? 'up' : 'down'}`, dir: change > 0 ? 'up' : 'down' };
}

export function duration(seconds: number): string {
  const s = Math.round(seconds);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}
