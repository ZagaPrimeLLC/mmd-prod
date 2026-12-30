import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { seedRows } from './seed';

/**
 * TEST COPY ONLY. A pretend database: example records, plus whatever this
 * browser changed, kept in this browser's own cookies. Nothing here can reach
 * Supabase, and two people looking at the test copy never see each other's edits.
 */
export type Row = Record<string, unknown>;
export type Tables = Record<string, Map<string, Row>>;
type Changes = Record<string, Record<string, Row | null>>;

export type CookieJar = {
  get(name: string): { value: string } | undefined;
  set(name: string, value: string, options: object): unknown;
  delete(name: string): unknown;
};

const NAME = 'mmdtc';
const CHUNK = 3200;
const MAX_CHUNKS = 4; // request headers have a size limit, so the copy does too

const KEYS: Record<string, string[]> = { cds_access: ['employee_id'], staff_licenses: ['employee_id', 'kind'], board_items: ['board_id', 'task_id'], daily_reports: ['day', 'author'], exclusion_checks: ['month', 'source', 'employee_id', 'other_id'] };
export const keyOf = (table: string, row: Row) => (KEYS[table] ?? ['id']).map((k) => String(row[k])).join('|');

function readChanges(jar: CookieJar): Changes {
  let packed = '';
  for (let i = 0; i < MAX_CHUNKS; i++) packed += jar.get(`${NAME}${i}`)?.value ?? '';
  if (!packed) return {};
  try {
    return JSON.parse(inflateRawSync(Buffer.from(packed, 'base64url'), { maxOutputLength: 2_000_000 }).toString()) as Changes;
  } catch {
    return {};
  }
}

export function load(jar: CookieJar, today: string): Tables {
  const tables: Tables = {};
  for (const [name, rows] of Object.entries(seedRows(today))) tables[name] = new Map(rows.map((r) => [keyOf(name, r), r]));
  for (const [name, rows] of Object.entries(readChanges(jar))) {
    const table = (tables[name] ??= new Map());
    for (const [key, row] of Object.entries(rows)) {
      if (row) table.set(key, row); else table.delete(key);
    }
  }
  return tables;
}

/** False when the browser has no room left. Nothing is saved in that case. */
export function save(jar: CookieJar, tables: Tables, today: string): boolean {
  const changes: Changes = {};
  const seeds = seedRows(today);
  for (const name of new Set([...Object.keys(tables), ...Object.keys(seeds)])) {
    const before = new Map((seeds[name] ?? []).map((r) => [keyOf(name, r), JSON.stringify(r)]));
    const diff: Record<string, Row | null> = {};
    for (const [key, row] of tables[name] ?? []) if (before.get(key) !== JSON.stringify(row)) diff[key] = row;
    for (const key of before.keys()) if (!tables[name]?.has(key)) diff[key] = null;
    if (Object.keys(diff).length > 0) changes[name] = diff;
  }
  const packed = deflateRawSync(JSON.stringify(changes), { level: 9 }).toString('base64url');
  if (packed.length > CHUNK * MAX_CHUNKS) return false;
  for (let i = 0; i < MAX_CHUNKS; i++) {
    const part = packed.slice(i * CHUNK, (i + 1) * CHUNK);
    if (part) jar.set(`${NAME}${i}`, part, { httpOnly: true, sameSite: 'lax', secure: !!process.env.VERCEL, path: '/', maxAge: 14 * 86400 });
    else jar.delete(`${NAME}${i}`);
  }
  return true;
}

export function clear(jar: CookieJar) {
  for (let i = 0; i < MAX_CHUNKS; i++) jar.delete(`${NAME}${i}`);
}
