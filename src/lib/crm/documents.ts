import { addDays } from './cds';

/** The document library: MMD's own policies, procedures and forms. Never a person's file. */
export const DOC_KINDS = [
  { key: 'policy',    label: 'Policies',        one: 'Policy' },
  { key: 'procedure', label: 'Procedures',      one: 'Procedure' },
  { key: 'form',      label: 'Blank forms',     one: 'Blank form' },
  { key: 'training',  label: 'Training',        one: 'Training' },
  { key: 'state',     label: 'State and DDD',   one: 'State or DDD' },
  { key: 'other',     label: 'Everything else', one: 'Something else' },
] as const;
export const DOC_BUCKET = 'mmd-documents';
export const DOC_MAX = 20 * 1024 * 1024;
export const DOC_TYPES = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'png', 'jpg', 'jpeg'];

export type Doc = {
  id: string; title: string; kind: string; body: string | null; link: string | null; file_path: string | null; file_name: string | null;
  review_on: string | null; archived_at: string | null; updated_at: string; updated_by: string | null;
};
export type DocInput = Pick<Doc, 'title' | 'kind' | 'body' | 'link' | 'file_path' | 'file_name' | 'review_on'>;

export const reviewState = (d: Pick<Doc, 'review_on'>, today: string) =>
  !d.review_on ? 'none' : d.review_on < today ? 'late' : d.review_on <= addDays(today, 30) ? 'soon' : 'good';

/** A web address people can open, or null. Only https, and nothing with a login in it. */
export function cleanLink(v: string): string | null {
  try {
    const u = new URL(v.trim());
    return u.protocol === 'https:' && !u.username && !u.password && u.hostname.includes('.') ? u.href.slice(0, 1000) : null;
  } catch {
    return null;
  }
}

export const cleanFile = (name: string) => name.replace(/[^a-zA-Z0-9._ -]/g, '_').slice(-100);

/** Free text can hold phone numbers and years, so this looks only for the shape of a Social Security number. */
export const hasSsn = (v: string) => /\b\d{3}-\d{2}-\d{4}\b/.test(v);

export function checkDoc(d: DocInput): string | null {
  if (!d.title) return 'Give it a title.';
  if (!DOC_KINDS.some((k) => k.key === d.kind)) return 'Choose what kind of document it is.';
  if (!d.body && !d.link && !d.file_path) return 'Add a file, a link or the steps.';
  if (hasSsn(d.title) || hasSsn(d.body ?? '')) return 'That looks like it holds a Social Security number. Keep those out of the library.';
  return null;
}

// ── Daily reports ──

export type Report = { id: string; day: string; author: string; done: string; stuck: string | null; next: string | null; updated_at: string };

/** "3 applicants, 1 staff record": what the change log saw one person do in a day. */
export function daySummary(log: { entity_type: string | null; entity_id: string | null }[], contacts: number): string {
  const NAMES: Record<string, [string, string]> = {
    application: ['applicant', 'applicants'], inquiry: ['website request', 'website requests'], booking: ['appointment', 'appointments'],
    employee: ['staff record', 'staff records'], training: ['training record', 'training records'], staff_license: ['license', 'licenses'],
    cds_access: ['CDS record', 'CDS records'], document: ['document', 'documents'],
  };
  const seen = new Map<string, Set<string>>();
  for (const r of log) if (r.entity_type && NAMES[r.entity_type]) seen.set(r.entity_type, (seen.get(r.entity_type) ?? new Set()).add(r.entity_id ?? ''));
  const parts = [...seen].map(([k, ids]) => `${ids.size} ${NAMES[k][ids.size === 1 ? 0 : 1]}`);
  if (contacts) parts.unshift(`${contacts} ${contacts === 1 ? 'call or message' : 'calls or messages'}`);
  return parts.join(', ');
}
