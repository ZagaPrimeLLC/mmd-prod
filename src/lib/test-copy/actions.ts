'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { clear } from './store';

export async function startOver() {
  if (process.env.NEXT_PUBLIC_MMD_TEST_COPY !== '1') return;
  clear(await cookies());
  revalidatePath('/dashboard', 'layout');
}
