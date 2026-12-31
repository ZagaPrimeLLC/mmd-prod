/**
 * Sends an email through MMD's own Microsoft 365, from one mailbox.
 *
 * There is no Microsoft password or secret to keep or renew. Vercel signs a
 * short lived token that says which project is asking, and Microsoft trusts
 * that project alone (Entra: Certificates & secrets, Federated credentials).
 */
export type MailSetup = { tenant: string; client: string; from: string };
type Fetch = typeof fetch;

export const mailSetup = (env: Record<string, string | undefined>): MailSetup | null => {
  const tenant = env.MMD_MAIL_TENANT_ID?.trim(), client = env.MMD_MAIL_CLIENT_ID?.trim(), from = env.MMD_MAIL_FROM?.trim();
  return tenant && client && from ? { tenant, client, from } : null;
};

/** The code Microsoft gives for a refusal, without the rest of its answer. */
async function refusal(what: string, res: Response): Promise<string> {
  const body = await res.json().catch(() => null) as { error?: string | { code?: string }; error_codes?: number[] } | null;
  const code = typeof body?.error === 'string' ? body.error_codes?.[0] ? `AADSTS${body.error_codes[0]}` : body.error : body?.error?.code;
  return `${what} (${[res.status, String(code ?? '').replace(/[^\w.-]/g, '').slice(0, 60)].filter(Boolean).join(' ')})`;
}

/** unsure: the email was handed over and no answer came back, so it may have gone. */
export type Answer<T> = { ok: true; value: T } | { ok: false; error: string; unsure?: true };

export async function microsoftToken(setup: MailSetup, vercelToken: string, get: Fetch = fetch): Promise<Answer<string>> {
  try {
    const res = await get(`https://login.microsoftonline.com/${encodeURIComponent(setup.tenant)}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials', client_id: setup.client, scope: 'https://graph.microsoft.com/.default',
        client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer', client_assertion: vercelToken,
      }),
      signal: AbortSignal.timeout(10_000), cache: 'no-store',
    });
    if (!res.ok) return { ok: false, error: await refusal('Microsoft did not accept the website', res) };
    const token = (await res.json() as { access_token?: string }).access_token;
    return token ? { ok: true, value: token } : { ok: false, error: 'Microsoft gave no token' };
  } catch {
    return { ok: false, error: 'Microsoft sign in could not be reached' };
  }
}

export async function sendMail(setup: MailSetup, token: string, to: string, mail: { subject: string; text: string }, get: Fetch = fetch): Promise<Answer<null>> {
  try {
    const res = await get(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(setup.from)}/sendMail`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: { subject: mail.subject, body: { contentType: 'Text', content: mail.text }, toRecipients: [{ emailAddress: { address: to } }] } }),
      signal: AbortSignal.timeout(15_000), cache: 'no-store',
    });
    return res.ok ? { ok: true, value: null } : { ok: false, error: await refusal('Microsoft did not send the email', res) };
  } catch {
    return { ok: false, error: 'Microsoft mail could not be reached', unsure: true };
  }
}
