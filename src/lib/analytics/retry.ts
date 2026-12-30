/** How long to wait before the one retry of a failed batch. null means give up. */
export function analyticsRetryDelay(status: number, retryAfter: string | null): number | null {
  if (!(status === 408 || status === 429 || status >= 500)) return null;
  const seconds = Number(retryAfter);
  return seconds > 0 ? Math.min(seconds, 300) * 1000 : 5_000;
}
