/**
 * What an administrator can switch off for one person, on top of their role.
 * The database enforces it (20261230020000_access_and_log.sql). The menu only
 * follows along.
 */
export const AREAS = [
  { key: 'requests',   label: 'Website requests', hint: 'inbox and contacts' },
  { key: 'applicants', label: 'Applicants',       hint: 'job applicants and imports' },
  { key: 'staff',      label: 'Staff records',    hint: 'employees, CDS access, licenses and training' },
] as const;
export type Area = (typeof AREAS)[number]['key'];
const KEYS: string[] = AREAS.map((a) => a.key);

export const cleanAreas = (v: unknown): Area[] => (Array.isArray(v) ? KEYS.filter((k) => v.includes(k)) as Area[] : []);
export const areaNames = (keys: Area[]) => AREAS.filter((a) => keys.includes(a.key)).map((a) => a.label.toLowerCase()).join(' and ');

// ── The change log. It keeps who, when and which fields, never what was typed. ──

export type LogRow = { id: string; actor_id: string | null; verb: string; entity_type: string | null; entity_id: string | null; meta: { fields?: string[] } | null; created_at: string };

const THING: Record<string, string> = {
  employee: 'a staff record', cds_access: 'CDS access', staff_license: 'a license', exclusion_check: 'an exclusion check', document: 'a document', training: 'a training record', training_type: 'the training list', application: 'an applicant',
  inquiry: 'a website request', booking: 'an appointment', team_role: 'someone’s access', team_member: 'the team', team_invite: 'the team',
  contact: 'a contact', job_post: 'a job', system: 'a system', system_note: 'a note on a system',
};
const FIELD: Record<string, string> = {
  full_name: 'name', job_title: 'job title', employment: 'status', ended_on: 'last day', approved_on: 'approval date', start_date: 'start date',
  step_owner_id: 'who owns the next step', owner_id: 'who owns it', areas_off: 'what they can open', email_alerts: 'what they are emailed', prior_login: 'earlier CDS login', application_id: 'the application it came from',
  type_id: 'the training', renews_months: 'how often it is renewed', employee_id: 'whose it is',
  file_path: 'the file', file_name: 'the file name', body: 'the text', review_on: 'review date', archived_at: 'put away',
  url: 'the address', purpose: 'what it is for', does: 'what we do there', tips: 'good to know', links: 'what it connects to', to_check: 'checked',
  requested_on: 'date requested', granted_on: 'date granted', removal_requested_on: 'date removal was requested', follow_up_on: 'follow up date',
};

/** "changed a staff record: status, last day" */
export function logLine(r: LogRow): string {
  const thing = r.entity_type ? THING[r.entity_type] ?? r.entity_type.replaceAll('_', ' ') : '';
  if (!['added', 'changed', 'deleted'].includes(r.verb)) return r.verb.toLowerCase().includes('team') || !thing ? r.verb : `${r.verb}, ${thing}`;
  const fields = (r.meta?.fields ?? []).map((f) => FIELD[f] ?? f.replace(/_(id|on|at)$/, '').replaceAll('_', ' '));
  return `${r.verb} ${thing}${r.verb === 'changed' && fields.length ? `: ${fields.join(', ')}` : ''}`;
}

export function logHref(r: LogRow): string | null {
  if (!r.entity_id || r.verb === 'deleted') return null;
  if (['employee', 'cds_access', 'staff_license'].includes(r.entity_type ?? '')) return `/dashboard/people/${r.entity_id}`;
  if (r.entity_type === 'inquiry' || r.entity_type === 'booking') return `/dashboard/inbox?r=${r.entity_id}`;
  if (r.entity_type === 'training' || r.entity_type === 'training_type') return '/dashboard/training';
  if (r.entity_type === 'document') return `/dashboard/documents/${r.entity_id}`;
  if (r.entity_type === 'system') return `/dashboard/systems/${r.entity_id}`;
  if (r.entity_type === 'system_note') return '/dashboard/systems';
  if (r.entity_type === 'application') return '/dashboard/recruitment';
  return null;
}
