import dns from 'node:dns/promises';
import { PipelineCache } from './cache.ts';
import { runWithConcurrency } from './cleaner.ts';
import type { LeadRecord } from './types.ts';

const EMAIL_SYNTAX_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

export function isValidEmailSyntax(email: string | null | undefined): boolean {
  if (!email || typeof email !== 'string') return false;
  return EMAIL_SYNTAX_REGEX.test(email.trim());
}

export async function hasValidMx(domain: string, cache: PipelineCache | null = null): Promise<boolean> {
  const normalized = domain.trim().toLowerCase();
  if (cache) {
    const cached = cache.getMxStatus(normalized);
    if (cached !== null) return cached;
  }

  let hasMx = false;
  let shouldCache = false;
  try {
    const records = await dns.resolveMx(normalized);
    hasMx = records.length > 0;
    shouldCache = true;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'ENOTFOUND' || code === 'ENODATA' || code === 'NXDOMAIN') {
      hasMx = false;
      shouldCache = true;
    }
  }

  if (cache && shouldCache) {
    cache.setMxStatus(normalized, hasMx);
  }
  return hasMx;
}

export async function verifyEmailMillionVerifier(options: {
  email: string;
  apiKey?: string | null;
  cache?: PipelineCache | null;
  timeoutMs?: number;
  checkMx?: boolean;
}): Promise<string> {
  const { email, apiKey = null, cache = null, timeoutMs = 15000, checkMx = true } = options;

  if (!isValidEmailSyntax(email)) return 'invalid';
  const cleanEmail = email.trim().toLowerCase();
  const domain = cleanEmail.split('@')[1];

  if (checkMx && !(await hasValidMx(domain, cache))) {
    return 'no_mx';
  }

  if (!apiKey) return 'mx_valid';

  if (cache) {
    const cached = cache.getEmailStatus(cleanEmail);
    if (cached) return cached;
  }

  let status = 'unknown';
  let shouldCache = false;
  try {
    const params = new URLSearchParams({ api: apiKey, email: cleanEmail, timeout: '10' });
    const res = await fetch(`https://api.millionverifier.com/api/v3/?${params.toString()}`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.ok) {
      const json = (await res.json()) as { result?: string };
      if (json.result) {
        status = json.result;
        shouldCache = true;
      }
    }
  } catch {
    // ignore
  }

  if (cache && shouldCache) {
    cache.setEmailStatus(cleanEmail, status);
  }
  return status;
}

export async function validateEmails(
  leads: LeadRecord[],
  options: {
    apiKey?: string | null;
    cache?: PipelineCache | null;
    timeoutMs?: number;
    allowCatchAll?: boolean;
    maxWorkers?: number;
    checkMx?: boolean;
    keepInvalid?: boolean;
  } = {},
): Promise<LeadRecord[]> {
  if (!leads.length) return [];

  const {
    apiKey = null,
    cache = null,
    timeoutMs = 15000,
    allowCatchAll = false,
    maxWorkers = 5,
    checkMx = true,
    keepInvalid = false,
  } = options;

  const uniqueEmails = Array.from(
    new Set(
      leads
        .map((r) => (typeof r.email === 'string' ? r.email.trim() : ''))
        .filter((e) => e && e.toLowerCase() !== 'nan'),
    ),
  );

  if (!uniqueEmails.length) {
    const withNone = leads.map((r) => ({ ...r, email_status: 'none' }));
    return keepInvalid ? withNone : [];
  }

  const statuses = new Map<string, string>();
  await runWithConcurrency(uniqueEmails, maxWorkers, async (email) => {
    const st = await verifyEmailMillionVerifier({ email, apiKey, cache, timeoutMs, checkMx });
    statuses.set(email, st);
  });

  const accepted = apiKey
    ? new Set(allowCatchAll ? ['ok', 'catch_all'] : ['ok'])
    : new Set(['mx_valid']);

  const mapped = leads.map((r) => {
    const em = typeof r.email === 'string' ? r.email.trim() : '';
    const emailStatus = em ? statuses.get(em) || 'none' : 'none';
    return { ...r, email_status: emailStatus };
  });

  if (keepInvalid) {
    return mapped.map((r) => ({
      ...r,
      email: accepted.has(r.email_status || '') ? r.email : null,
    }));
  }

  return mapped.filter((r) => accepted.has(r.email_status || ''));
}
