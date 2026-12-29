'use client';
import { createBrowserClient } from '@supabase/ssr';
import { testCopyRequest } from '@/lib/test-copy/actions';

const SCHEMA = process.env.NEXT_PUBLIC_SUPABASE_SCHEMA ?? 'proj_mmd';

export function createClient() {
  const client = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { db: { schema: SCHEMA } }
  );
  if (process.env.NEXT_PUBLIC_MMD_TEST_COPY !== '1') return client;
  // On the test copy the website's request forms save to this browser's own cookies.
  return new Proxy(client, {
    get(target, key) {
      if (key === 'from') {
        return (table: string) => (table === 'inquiries' || table === 'bookings'
          ? { insert: (row: Record<string, unknown>) => testCopyRequest(table, row) }
          : target.from(table));
      }
      const value = Reflect.get(target, key);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}
