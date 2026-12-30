import { addBusinessDays, officeDay, type CdsAccess, type Employee } from '../crm/cds';
import { CDS_CARD, OPERATIONS_BOARD, TEAM, TEST_USER, cdsCard } from './seed';
import { liveReport, siteReport } from './analytics';
import { keyOf, load, save, type CookieJar, type Row, type Tables } from './store';

/**
 * TEST COPY ONLY. Stands in for the Supabase client with the small part of its
 * query language the CRM pages use. It makes no network calls.
 */

type Out = { data: unknown; error: { message: string } | null; count: number | null };
const FULL = 'The test copy is full. Press Start over in the banner to clear it.';

/** Which table an embedded name reads, and how the two are joined. */
const JOINS: Record<string, { from: string; one: boolean; on: (parent: Row, child: Row) => boolean }> = {
  'trainings.employees':      { from: 'employees',      one: true,  on: (p, c) => p.employee_id === c.id },
  'assignments.employees':    { from: 'employees',      one: true,  on: (p, c) => p.employee_id === c.id },
  'assignments.workflows':    { from: 'workflows',      one: true,  on: (p, c) => p.workflow_id === c.id },
  'applications.applicants':  { from: 'applicants',     one: true,  on: (p, c) => p.applicant_id === c.id },
  'applications.job_posts':   { from: 'job_posts',      one: true,  on: (p, c) => p.job_post_id === c.id },
  'employees.trainings':      { from: 'trainings',      one: false, on: (p, c) => c.employee_id === p.id },
  'employees.assignments':    { from: 'assignments',    one: false, on: (p, c) => c.employee_id === p.id },
  'employees.cds_access':     { from: 'cds_access',     one: true,  on: (p, c) => c.employee_id === p.id },
  'employees.staff_licenses': { from: 'staff_licenses', one: false, on: (p, c) => c.employee_id === p.id },
  'workflows.workflow_steps': { from: 'workflow_steps', one: false, on: (p, c) => c.workflow_id === p.id },
  'board_items.tasks':        { from: 'tasks',          one: true,  on: (p, c) => p.task_id === c.id },
  'board_items.boards':       { from: 'boards',         one: true,  on: (p, c) => p.board_id === c.id },
};

const DEFAULTS: Record<string, () => Row> = {
  employees:   () => ({ email: null, phone: null, start_date: null, approved_on: null, ended_on: null, step: null, step_owner_id: null, is_example: false }),
  cds_access:  () => ({ prior_login: null, other_agency: null, requested_on: null, granted_on: null, removal_requested_on: null }),
  staff_licenses: () => ({ checked_on: null, reminded: null }),
  training_types: () => ({ category: 'Everything else', renews_months: null, archived_at: null }),
  inquiries:   () => ({ status: 'new', owner_id: null, answered_at: null, email: null, phone: null, message: null, service_interested: null, source_page: null, cta: null, attribution: null, contact_attempts: 0, last_contact_at: null, follow_up_on: addBusinessDays(officeDay(), 1) }),
  bookings:    () => ({ status: 'requested', answered_at: null, email: null, phone: null, notes: null, cta: null }),
  documents:   () => ({ archived_at: null, updated_by: TEST_USER }),
  systems:     () => ({ archived_at: null, to_check: false }),
  system_notes: () => ({ archived_at: null, author: TEST_USER }),
  exclusion_checks: () => ({ checked_on: officeDay(), checked_by: TEST_USER }),
  cds_emails:  () => ({ names: [], status: 'sending', error: null, sent_by: TEST_USER, finished_at: null }),
  tasks:       () => ({ notes: null, stage: 'todo', status: 'open', labels: [], owner_id: null, due_at: null, completed_at: null }),
  assignments: () => ({ sent_at: null, open_count: 0, last_opened_at: null, token: crypto.randomUUID(), expires_at: new Date(Date.now() + 30 * 864e5).toISOString() }),
};
const NO_ID = new Set(['cds_access', 'staff_licenses', 'board_items']);

/** The change log, as the database trigger keeps it: field names, never values. */
const LOGGED: Record<string, string> = { employees: 'employee', cds_access: 'cds_access', staff_licenses: 'staff_license', trainings: 'training', training_types: 'training_type', applications: 'application', inquiries: 'inquiry', bookings: 'booking', team_roles: 'team_role', exclusion_checks: 'exclusion_check', documents: 'document', systems: 'system', system_notes: 'system_note' };
const QUIET = ['updated_at', 'last_contact_at', 'contact_attempts', 'closed_from', 'answered_at', 'handled_at', 'reminded', 'checked_by', 'updated_by'];
function logChange(db: Tables, table: string, before: Row | undefined, after: Row | undefined) {
  if (!LOGGED[table] || (!before && ['applications', 'inquiries', 'bookings', 'exclusion_checks'].includes(table))) return;
  const fields = before && after ? Object.keys(after).filter((k) => !QUIET.includes(k) && JSON.stringify(after[k]) !== JSON.stringify(before[k])) : [];
  if (before && after && fields.length === 0) return;
  const r = (after ?? before)!;
  const row = { id: crypto.randomUUID(), actor_id: TEST_USER, verb: !before ? 'added' : after ? 'changed' : 'deleted', entity_type: LOGGED[table],
    entity_id: r.employee_id ?? r.user_id ?? r.id, meta: fields.length ? { fields } : {}, created_at: new Date().toISOString() };
  (db.activity_log ??= new Map()).set(row.id, row);
}

class Query implements PromiseLike<Out> {
  private op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  private columns = '*';
  private values: Row[] = [];
  private filters: ((r: Row) => boolean)[] = [];
  private sorts: { by: string; up: boolean; nullsFirst: boolean }[] = [];
  private window: [number, number] = [0, Infinity];
  private shape: 'many' | 'maybe' | 'one' = 'many';

  constructor(private table: string, private jar: CookieJar) {}

  select(columns = '*') { this.columns = columns; return this; }
  insert(v: Row | Row[]) { this.op = 'insert'; this.values = [v].flat(); return this; }
  upsert(v: Row | Row[]) { this.op = 'upsert'; this.values = [v].flat(); return this; }
  update(v: Row) { this.op = 'update'; this.values = [v]; return this; }
  delete() { this.op = 'delete'; return this; }

  private where(f: (r: Row) => boolean) { this.filters.push(f); return this; }
  eq(k: string, v: unknown) { return this.where((r) => r[k] === v); }
  neq(k: string, v: unknown) { return this.where((r) => r[k] !== v); }
  is(k: string, v: unknown) { return this.where((r) => (r[k] ?? null) === v); }
  not(k: string, _is: 'is', v: null) { return this.where((r) => (r[k] ?? null) !== v); }
  in(k: string, v: unknown[]) { return this.where((r) => v.includes(r[k])); }
  gte(k: string, v: string) { return this.where((r) => r[k] != null && String(r[k]) >= v); }
  lt(k: string, v: string) { return this.where((r) => r[k] != null && String(r[k]) < v); }
  /** Only comment search uses this, and the test copy holds no comments. */
  or() { return this; }
  abortSignal() { return this; }
  order(by: string, o: { ascending?: boolean; nullsFirst?: boolean } = {}) {
    const up = o.ascending ?? true;
    this.sorts.push({ by, up, nullsFirst: o.nullsFirst ?? !up });
    return this;
  }
  limit(n: number) { this.window = [0, n - 1]; return this; }
  range(a: number, b: number) { this.window = [a, b]; return this; }
  maybeSingle() { this.shape = 'maybe'; return this; }
  single() { this.shape = 'one'; return this; }

  then<A = Out, B = never>(ok?: ((v: Out) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    return new Promise<Out>((resolve) => resolve(this.run())).then(ok, no);
  }

  private run(): Out {
    const today = officeDay();
    const db = load(this.jar, today);
    const table = (db[this.table] ??= new Map());
    const now = new Date().toISOString();
    let rows: Row[];

    if (this.op === 'insert' || this.op === 'upsert') {
      rows = this.values.map((v) => {
        const base = { ...(NO_ID.has(this.table) ? {} : { id: crypto.randomUUID(), created_at: now, updated_at: now }), ...DEFAULTS[this.table]?.() };
        const old = this.op === 'upsert' ? table.get(keyOf(this.table, v)) : undefined;
        return { ...(old ?? base), ...v };
      });
      if (this.op === 'insert' && rows.some((r) => table.has(keyOf(this.table, r)))) return { data: null, error: { message: 'duplicate key', code: '23505' } as Out['error'], count: null };
      if (this.table === 'cds_emails') for (const r of rows) r.names = (r.employee_ids as string[]).map((id) => db.employees.get(id)?.full_name ?? '');
      for (const r of rows) {
        logChange(db, this.table, this.op === 'upsert' ? table.get(keyOf(this.table, r)) : undefined, r);
        table.set(keyOf(this.table, r), r);
      }
      // ... and when a member of staff came from an application.
      for (const r of this.table === 'employees' ? rows : []) {
        const free = (a: Row) => ![...db.employees.values()].some((e) => e !== r && e.application_id === a.id);
        const mine = (a: Row) => r.email && db.applicants?.get(String(a.applicant_id))?.email === r.email && free(a);
        r.application_id ??= [...(db.applications?.values() ?? [])].filter(mine).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0]?.id ?? null;
        const app = db.applications?.get(String(r.application_id));
        if (app) db.applications.set(String(app.id), { ...app, stage: 'completed', follow_up_on: null });
      }
      // What the database triggers do when a contact is noted.
      for (const r of this.table === 'contact_log' ? rows : []) {
        const about = r.application_id ? 'applications' : 'inquiries';
        const row = db[about]?.get(String(r.application_id ?? r.inquiry_id));
        if (row) db[about].set(String(row.id), { ...row, contact_attempts: Number(row.contact_attempts ?? 0) + 1, last_contact_at: now });
      }
      // What the database triggers do when a request comes in.
      if (this.table === 'inquiries' || this.table === 'bookings') {
        for (const r of rows) {
          const alert = { id: crypto.randomUUID(), user_id: TEST_USER, kind: this.table === 'bookings' ? 'booking' : 'request', about: r.id, n: 1, created_at: now, read_at: null };
          (db.team_alerts ??= new Map()).set(alert.id, alert);
        }
      }
    } else {
      rows = [...table.values()].filter((r) => this.filters.every((f) => f(r)));
      if (this.op === 'update') {
        const before = rows;
        const k = { applications: 'stage', inquiries: 'status' }[this.table];
        rows = rows.map((r) => {
          const next = { ...r, ...this.values[0] };
          if (k && next[k] !== r[k]) next.closed_from = next[k] === 'archived' || next[k] === 'closed' ? r[k] : null;
          if (this.table === 'documents') {
            Object.assign(next, { updated_at: now });
            if (['body', 'link', 'file_path'].some((f) => next[f] !== r[f])) {
              const v = { id: crypto.randomUUID(), document_id: r.id, body: r.body, link: r.link, file_path: r.file_path, file_name: r.file_name, from_at: r.updated_at, until_at: now };
              (db.document_versions ??= new Map()).set(v.id, v);
            }
          }
          logChange(db, this.table, r, next);
          return next;
        });
        if ('status' in this.values[0] && 'answered_at' in (rows[0] ?? {})) {
          rows = rows.map((r) => ({ ...r, answered_at: r.status === 'new' || r.status === 'requested' ? null : r.answered_at ?? now }));
        }
        for (const r of before) table.delete(keyOf(this.table, r));
        for (const r of rows) table.set(keyOf(this.table, r), r);
      }
      if (this.op === 'delete') for (const r of rows) { table.delete(keyOf(this.table, r)); logChange(db, this.table, r, undefined); }
    }
    if (this.op !== 'select' && !save(this.jar, db, today)) return this.fail(FULL);

    for (const s of [...this.sorts].reverse()) {
      rows.sort((a, b) => {
        const [x, y] = [a[s.by] ?? null, b[s.by] ?? null];
        if (x === null || y === null) return x === y ? 0 : (x === null) === s.nullsFirst ? -1 : 1;
        const order = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
        return s.up ? order : -order;
      });
    }
    const count = rows.length;
    rows = rows.slice(this.window[0], this.window[1] + 1).map((r) => this.embed(r, db));
    if (this.shape === 'many') return { data: rows, error: null, count };
    if (this.shape === 'one' && rows.length !== 1) return this.fail('That record could not be found.');
    return { data: rows[0] ?? null, error: null, count };
  }

  private embed(row: Row, db: Tables): Row {
    const out = { ...row };
    for (const [, name] of this.columns.matchAll(/(\w+)\(/g)) {
      const join = JOINS[`${this.table}.${name}`];
      if (!join) continue;
      const found = [...(db[join.from]?.values() ?? [])].filter((c) => join.on(row, c));
      out[name] = join.one ? found[0] ?? null : found;
    }
    return out;
  }

  private fail(message: string): Out { return { data: null, error: { message }, count: null }; }
}

function runCheck(jar: CookieJar): Out {
  const today = officeDay();
  const db = load(jar, today);
  const access = new Map([...db.cds_access.values()].map((a) => [a.employee_id as string, a as unknown as CdsAccess]));
  const card = cdsCard([...db.employees.values()] as unknown as Employee[], access, today);
  const now = new Date().toISOString();
  const old = db.tasks.get(CDS_CARD);
  if (old) {
    const done = card.due === 0;
    db.tasks.set(CDS_CARD, {
      ...old, updated_at: now,
      ...(done ? { stage: 'done', status: 'done', completed_at: old.completed_at ?? now } : {
        title: card.title, notes: card.notes, owner_id: old.owner_id ?? TEST_USER, priority: card.late > 0 ? 'high' : 'normal',
        stage: old.stage === 'done' ? 'todo' : old.stage, status: 'open', completed_at: null,
      }),
    });
    const link = { board_id: OPERATIONS_BOARD, task_id: CDS_CARD };
    const key = keyOf('board_items', link);
    if (!db.board_items.has(key)) db.board_items.set(key, { ...link, position: 1000, added_by: null });
  }
  if (!save(jar, db, today)) return { data: null, error: { message: FULL }, count: null };
  return { data: { due: card.due, late: card.late, card: !!old }, error: null, count: null };
}

function removeExamples(jar: CookieJar): Out {
  const today = officeDay();
  const db = load(jar, today);
  const gone = new Set([...db.employees.values()].filter((e) => e.is_example).map((e) => e.id));
  for (const name of ['trainings', 'assignments', 'cds_access', 'staff_licenses']) {
    for (const [key, r] of db[name] ?? []) if (gone.has(r.employee_id)) db[name].delete(key);
  }
  for (const id of gone) db.employees.delete(String(id));
  if (!save(jar, db, today)) return { data: null, error: { message: FULL }, count: null };
  return { data: gone.size, error: null, count: null };
}

export function testCopyClient(jar: CookieJar) {
  const user = { id: TEST_USER, email: 'kelvin@example.com' };
  return {
    auth: {
      getUser: async () => ({ data: { user }, error: null }),
      signOut: async () => ({ error: null }),
    },
    from: (table: string) => new Query(table === 'library_documents' ? 'documents' : table, jar),
    rpc: async (name: string, args: Record<string, string> = {}): Promise<Out> => {
      if (name === 'site_report') return { data: siteReport(jar, args.p_from, args.p_to), error: null, count: null };
      if (name === 'site_live') return { data: liveReport(jar), error: null, count: null };
      if (name === 'mmd_role') return { data: 'admin', error: null, count: null };
      if (name === 'team_list') return { data: TEAM, error: null, count: null };
      if (name === 'my_areas_off') return { data: [], error: null, count: null };
      if (name === 'run_cds_check') return runCheck(jar);
      if (name === 'remove_example_staff') return removeExamples(jar);
      if (name === 'make_alert_email_key' || name === 'stop_alert_emails') {
        const db = load(jar, officeDay());
        const made = name === 'make_alert_email_key';
        db.alert_email_setup.set('1', { id: '1', key_made_at: made ? new Date().toISOString() : null, last_sent_at: null, last_error: null, last_error_at: null });
        return save(jar, db, officeDay()) ? { data: made ? 'mmd_mail_test_copy_not_a_real_key' : null, error: null, count: null } : { data: null, error: { message: FULL }, count: null };
      }
      if (name === 'test_alert_email') return { data: null, error: { message: 'Nothing is emailed from the test copy. On the live CRM this sends one to you.' }, count: null };
      return { data: null, error: { message: 'That is not part of the test copy.' }, count: null };
    },
  };
}
