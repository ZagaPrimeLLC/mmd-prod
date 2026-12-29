'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { forgetVisits } from './analytics';
import { clear } from './store';

export async function startOver() {
  if (process.env.NEXT_PUBLIC_MMD_TEST_COPY !== '1') return;
  const jar = await cookies();
  clear(jar);
  forgetVisits(jar);
  revalidatePath('/dashboard', 'layout');
}
