import { cleanLink, hasSsn } from './documents';

/** The outside systems the agency works in. Links and notes, never a login or anything about a client. */
export type SystemLink = { to: string; way: 'out' | 'in'; what: string };
export type System = {
  id: string; name: string; url: string; purpose: string; does: string | null; tips: string | null; logo: string | null; picture: string | null;
  color: string; links: SystemLink[]; position: number; to_check: boolean; archived_at: string | null;
};
export type SystemInput = Pick<System, 'name' | 'url' | 'purpose' | 'does' | 'tips' | 'logo' | 'picture' | 'color' | 'links'>;
export type SystemNote = { id: string; system_id: string; body: string; author: string | null; created_at: string; archived_at: string | null };

export const COLORS = [
  { key: '#1e3a8a', label: 'Navy' }, { key: '#0b5cab', label: 'Blue' }, { key: '#c8141c', label: 'Red' }, { key: '#c2570c', label: 'Orange' },
  { key: '#0b6b35', label: 'Green' }, { key: '#0f6b7a', label: 'Teal' }, { key: '#6b2fa0', label: 'Purple' },
] as const;
export const LOGO_MAX = 60000;
export const PICTURE_MAX = 160000;
export const MAX_LINKS = 12;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PICTURE = /^(\/images\/systems\/[a-z0-9-]+\.(webp|png)|data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+)$/;

export const lines = (v: string | null) => (v ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
export const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
export const isPicture = (v: string, max: number) => v.length <= max && PICTURE.test(v);

/** Why this text cannot be kept, or null. Catches the plain cases. The line on the page asks people for the rest. */
export function secretIn(v: string): string | null {
  if (hasSsn(v)) return 'That looks like it holds a Social Security number. Keep those out.';
  if (/(?<!\d)\d{12}(?!\d)/.test(v)) return 'That looks like it holds a Medicaid number. Keep client details out.';
  if (/\b(learner ?ids?|user ?ids?|verification ?codes?|last ?(four|4)( digits)?)\b[^\n]{0,20}?\d{4}/i.test(v)) {
    return 'That looks like it holds a course login, which has Social Security digits in it. Keep those out.';
  }
  if (/\b(pass ?words?|pass ?codes?|pwd|pin|user ?names?|user ?id)\s*[:=]\s*\S/i.test(v) || /\b(pass ?word|pass ?code|pwd|pin)\s+is\s+(?=\S*[\d!@#$%^&*])\S+/i.test(v)) {
    return 'That looks like it holds a login. Keep passwords out of here.';
  }
  return null;
}

/** The connections typed on the form, or null when they cannot be read. */
export function cleanLinks(raw: string, self: string | null): SystemLink[] | null {
  try {
    const v: unknown = JSON.parse(raw || '[]');
    if (!Array.isArray(v) || v.length > MAX_LINKS) return null;
    const out: SystemLink[] = [];
    for (const l of v as Record<string, unknown>[]) {
      const what = String(l?.what ?? '').trim();
      if (!UUID.test(String(l?.to)) || l.to === self || !what || what.length > 120) return null;
      out.push({ to: String(l.to), way: l.way === 'in' ? 'in' : 'out', what });
    }
    return out;
  } catch {
    return null;
  }
}

export function checkSystem(s: SystemInput): string | null {
  if (!s.name) return 'Give it a name.';
  if (!s.url || cleanLink(s.url) !== s.url) return 'The address has to be a full one that starts with https.';
  if (!s.purpose) return 'Say in one line what it is for.';
  if (s.logo && !isPicture(s.logo, LOGO_MAX)) return 'That logo could not be used. Try a smaller one.';
  if (s.picture && !isPicture(s.picture, PICTURE_MAX)) return 'That picture could not be used. Try a smaller one.';
  if (!COLORS.some((c) => c.key === s.color)) return 'Choose a color.';
  return [s.name, s.purpose, s.does ?? '', s.tips ?? '', ...s.links.map((l) => l.what)].map(secretIn).find(Boolean) ?? null;
}

// ── How they connect ──

export type Edge = { n: number; from: string; to: string; what: string };

/** Every connection once, always from the system that sends to the one that receives. */
export function edgesOf(systems: Pick<System, 'id' | 'links'>[]): Edge[] {
  const known = new Set(systems.map((s) => s.id));
  const seen = new Set<string>();
  const out: Edge[] = [];
  for (const s of systems) {
    for (const l of s.links ?? []) {
      if (!known.has(l.to)) continue;
      const [from, to] = l.way === 'in' ? [l.to, s.id] : [s.id, l.to];
      const key = `${from}|${to}|${l.what.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ n: out.length + 1, from, to, what: l.what });
    }
  }
  return out;
}

export type MapNode = { id: string; x: number; y: number };
export type MapEdge = Edge & { d: string; mx: number; my: number };
export type SystemMap = { width: number; height: number; box: { w: number; h: number }; nodes: MapNode[]; edges: MapEdge[] };

/** Left to right: each system sits one column after the last one that feeds it. Anything not connected is left out. */
export function mapOf(systems: Pick<System, 'id' | 'links'>[]): SystemMap | null {
  const edges = edgesOf(systems);
  if (edges.length === 0) return null;
  const ids = systems.map((s) => s.id).filter((id) => edges.some((e) => e.from === id || e.to === id));
  const level = new Map<string, number>();
  const depth = (id: string, path: string[]): number => {
    if (level.has(id)) return level.get(id)!;
    if (path.includes(id)) return -1; // two that feed each other
    const d = Math.max(-1, ...edges.filter((e) => e.to === id).map((e) => depth(e.from, [...path, id]))) + 1;
    if (path.length === 0) level.set(id, d);
    return d;
  };
  ids.forEach((id) => depth(id, []));

  const width = 1000;
  const cols = [...new Set(level.values())].sort((a, b) => a - b).map((l) => ids.filter((id) => level.get(id) === l));
  const step = width / cols.length;
  const box = { w: Math.min(210, step - 70), h: 92 };
  const col = new Map(cols.flatMap((c, i) => c.map((id) => [id, i] as const)));
  const arched = (e: Edge) => col.get(e.to)! - col.get(e.from)! !== 1;
  const row = 136;
  const top = edges.some(arched) ? 84 : 22;
  const tall = Math.max(...cols.map((c) => c.length)) * row;
  const height = top + tall;
  const at = new Map(cols.flatMap((c, i) => c.map((id, j) => [id, { id, x: step * (i + 0.5), y: top + ((j + 0.5) * tall) / c.length }] as const)));

  // Lines that leave or reach the same side of a box are spread out so they stay apart.
  const spread = (e: Edge, end: 'from' | 'to') => {
    const same = edges.filter((o) => o[end] === e[end] && arched(o) === arched(e));
    return (same.indexOf(e) - (same.length - 1) / 2) * 20;
  };
  return {
    width, height, box, nodes: [...at.values()],
    edges: edges.map((e) => {
      const a = at.get(e.from)!; const b = at.get(e.to)!;
      if (arched(e)) {
        const x1 = a.x + spread(e, 'from'); const x2 = b.x + spread(e, 'to');
        const y1 = a.y - box.h / 2; const y2 = b.y - box.h / 2 - 8;
        // High enough to pass over every box in the columns between them.
        const [c1, c2] = [col.get(e.from)!, col.get(e.to)!].sort((p, q) => p - q);
        const over = Math.min(y1, y2, ...[...at.values()].filter((n) => col.get(n.id)! > c1 && col.get(n.id)! < c2).map((n) => n.y - box.h / 2));
        const up = Math.max(88, ((y1 + y2) / 2 - over + 34) / 0.75);
        return { ...e, d: `M ${x1} ${y1} C ${x1} ${y1 - up}, ${x2} ${y2 - up}, ${x2} ${y2}`, mx: (x1 + x2) / 2, my: (y1 + y2) / 2 - up * 0.75 };
      }
      const x1 = a.x + box.w / 2; const x2 = b.x - box.w / 2 - 8; const y1 = a.y + spread(e, 'from'); const y2 = b.y + spread(e, 'to'); const mid = (x1 + x2) / 2;
      return { ...e, d: `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`, mx: mid, my: (y1 + y2) / 2 };
    }),
  };
}
