'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { testCopyClient } from './client';
import { forgetVisits } from './analytics';
import { clear } from './store';

export async function startOver() {
  if (process.env.NEXT_PUBLIC_MMD_TEST_COPY !== '1') return;
  const jar = await cookies();
  clear(jar);
  forgetVisits(jar);
  revalidatePath('/dashboard', 'layout');
}

/** The website's request forms on the test copy. Saved in this browser only. */
export async function testCopyRequest(table: 'inquiries' | 'bookings', row: Record<string, unknown>): Promise<{ error: { message: string } | null }> {
  if (process.env.NEXT_PUBLIC_MMD_TEST_COPY !== '1' || !['inquiries', 'bookings'].includes(table)) return { error: { message: 'Not available.' } };
  const { error } = await testCopyClient(await cookies()).from(table).insert(row);
  return { error };
}
