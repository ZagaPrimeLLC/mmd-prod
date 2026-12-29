import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';

type CookieToSet = { name: string; value: string; options?: CookieOptions };

const SCHEMA = process.env.NEXT_PUBLIC_SUPABASE_SCHEMA ?? 'proj_mmd';

export async function createClient() {
  const cookieStore = await cookies();
  if (process.env.NEXT_PUBLIC_MMD_TEST_COPY === '1') {
    const { testCopyClient } = await import('@/lib/test-copy/client');
    return testCopyClient(cookieStore) as never;
  }
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      db: { schema: SCHEMA },
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (toSet: CookieToSet[]) => {
          try {
            toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // called from a Server Component; the proxy refreshes the session instead
          }
        },
      },
    }
  );
}
