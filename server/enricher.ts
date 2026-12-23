import { PipelineCache } from './cache.ts';
import { runWithConcurrency } from './cleaner.ts';
import type { LeadRecord } from './types.ts';

class RateLimiter {
  private readonly minIntervalMs: number;
  private nextAvailable = 0;

  constructor(callsPerSecond: number) {
    this.minIntervalMs = callsPerSecond > 0 ? 1000 / callsPerSecond : 0;
  }

  async acquire(): Promise<void> {
    if (this.minIntervalMs <= 0) return;
    const now = Date.now();
    const waitMs = Math.max(0, this.nextAvailable - now);
    this.nextAvailable = Math.max(now, this.nextAvailable) + this.minIntervalMs;
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
}

interface PersonData {
  first_name?: string | null;
  last_name?: string | null;
  title?: string | null;
  email?: string | null;
  linkedin_url?: string | null;
  seniority?: string | null;
}

function selectBestPerson(people: Array<Record<string, unknown>>): PersonData | null {
  if (!people.length) return null;
  const lead = people.find((c) => Boolean(c.email)) || people[0];
  return {
    first_name: (lead.first_name as string | null) ?? null,
    last_name: (lead.last_name as string | null) ?? null,
    title: (lead.title as string | null) ?? null,
    email: (lead.email as string | null) ?? null,
    linkedin_url: (lead.linkedin_url as string | null) ?? null,
    seniority: (lead.seniority as string | null) ?? null,
  };
}

async function enrichDomainApollo(
  domain: string,
  targetTitles: readonly string[],
  targetSeniorities: readonly string[],
  apiKey: string | null,
  cache: PipelineCache | null,
  timeoutMs: number,
  limiter: RateLimiter | null,
): Promise<PersonData | null> {
  if (!apiKey || !domain || !domain.trim()) return null;

  if (cache) {
    const hit = cache.getApollo(domain);
    if (hit.hit) return (hit.value as PersonData | null) ?? null;
  }

  if (limiter) await limiter.acquire();

  let personData: PersonData | null = null;
  let shouldCache = false;

  try {
    const res = await fetch('https://api.apollo.io/v1/mixed_people/search', {
      method: 'POST',
      headers: {
        'Cache-Control': 'no-cache',
        'Content-Type': 'application/json',
        'X-Api-Key': apiKey,
      },
      body: JSON.stringify({
        q_organization_domains: domain,
        person_titles: [...targetTitles],
        person_seniorities: [...targetSeniorities],
        page: 1,
        per_page: 5,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (res.ok) {
      const data = (await res.json()) as { people?: Array<Record<string, unknown>> };
      personData = selectBestPerson(data.people || []);
      shouldCache = true;
    } else if (res.status === 404 || res.status === 422) {
      shouldCache = true;
    }
  } catch {
    // ignore network failure
  }

  if (cache && shouldCache) {
    cache.setApollo(domain, personData as Record<string, unknown> | null);
  }
  return personData;
}

interface CnpjInfo {
  razao_social?: string | null;
  cnae?: string | null;
  partner_name?: string | null;
  partner_role?: string | null;
}

function toTitleCase(text: string): string {
  return text
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

async function enrichCnpjBrasilApi(
  cnpj: string | null | undefined,
  cache: PipelineCache | null,
  timeoutMs: number,
  limiter: RateLimiter | null,
): Promise<CnpjInfo | null> {
  if (!cnpj || typeof cnpj !== 'string') return null;
  const digits = cnpj.replace(/\D/g, '');
  if (digits.length !== 14) return null;

  if (cache) {
    const hit = cache.getCnpj(digits);
    if (hit.hit) return (hit.value as CnpjInfo | null) ?? null;
  }

  if (limiter) await limiter.acquire();

  let cnpjData: CnpjInfo | null = null;
  let shouldCache = false;

  try {
    const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${digits}`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.ok) {
      const raw = (await res.json()) as {
        razao_social?: string;
        cnae_fiscal_descricao?: string;
        qsa?: Array<{ nome_socio?: string; qualificacao_socio?: string }>;
      };
      const qsa = raw.qsa || [];
      let partnerName = '';
      let partnerRole = '';
      if (qsa.length > 0 && qsa[0]) {
        partnerName = toTitleCase((qsa[0].nome_socio || '').trim());
        partnerRole = (qsa[0].qualificacao_socio || '').trim();
      }
      cnpjData = {
        razao_social: raw.razao_social ?? null,
        cnae: raw.cnae_fiscal_descricao ?? null,
        partner_name: partnerName || null,
        partner_role: partnerRole || null,
      };
      shouldCache = true;
    } else if (res.status === 404) {
      shouldCache = true;
    }
  } catch {
    // ignore
  }

  if (cache && shouldCache) {
    cache.setCnpj(digits, cnpjData as Record<string, unknown> | null);
  }
  return cnpjData;
}

function extractFallbackEmail(row: LeadRecord): [string | null, string | null] {
  const scraped = row.scraped_emails || '';
  if (scraped.trim()) {
    const first = scraped.split(',')[0].trim();
    if (first) return [first, 'site_scrape'];
  }
  if (row.maps_email && row.maps_email.trim()) {
    return [row.maps_email.trim().toLowerCase(), 'maps'];
  }
  return [null, null];
}

export async function batchEnrich(
  leads: LeadRecord[],
  options: {
    targetTitles: readonly string[];
    targetSeniorities: readonly string[];
    apiKey?: string | null;
    cache?: PipelineCache | null;
    timeoutMs?: number;
    maxWorkers?: number;
    rateLimitPerSec?: number;
    enableCnpjEnrichment?: boolean;
    brasilapiRateLimitPerSec?: number;
    requireEmail?: boolean;
  },
): Promise<LeadRecord[]> {
  if (!leads.length) return [];

  const {
    targetTitles,
    targetSeniorities,
    apiKey = null,
    cache = null,
    timeoutMs = 15000,
    maxWorkers = 5,
    rateLimitPerSec = 4.0,
    enableCnpjEnrichment = true,
    brasilapiRateLimitPerSec = 0.35,
    requireEmail = true,
  } = options;

  const apolloLimiter = apiKey ? new RateLimiter(rateLimitPerSec) : null;
  const brasilapiLimiter = new RateLimiter(brasilapiRateLimitPerSec);

  const enriched = await runWithConcurrency(leads, maxWorkers, async (row) => {
    const domain = (row.domain || '').trim();
    const person = domain
      ? await enrichDomainApollo(domain, targetTitles, targetSeniorities, apiKey, cache, timeoutMs, apolloLimiter)
      : null;

    const cnpjInfo = enableCnpjEnrichment
      ? await enrichCnpjBrasilApi(row.cnpj, cache, Math.min(timeoutMs, 10000), brasilapiLimiter)
      : null;

    const merged: LeadRecord = { ...row };
    if (cnpjInfo) {
      merged.razao_social = cnpjInfo.razao_social ?? merged.razao_social;
      merged.cnae = cnpjInfo.cnae ?? merged.cnae;
    }

    if (person && person.email) {
      Object.assign(merged, person);
      merged.email_source = 'apollo';
    } else {
      const [fallbackEmail, fallbackSource] = extractFallbackEmail(row);
      if (person) {
        if (person.first_name) merged.first_name = person.first_name;
        if (person.last_name) merged.last_name = person.last_name;
        if (person.title) merged.title = person.title;
        if (person.linkedin_url) merged.linkedin_url = person.linkedin_url;
        if (person.seniority) merged.seniority = person.seniority;
      }
      if (fallbackEmail) {
        merged.email = fallbackEmail;
        merged.email_source = fallbackSource;
      } else if (requireEmail) {
        return null;
      } else {
        merged.email = merged.email ?? null;
        merged.email_source = merged.email_source ?? null;
      }
    }

    if (!merged.first_name && cnpjInfo?.partner_name) {
      const parts = cnpjInfo.partner_name.split(/\s+/);
      merged.first_name = parts[0] || null;
      merged.last_name = parts.slice(1).join(' ') || '';
      if (!merged.title && cnpjInfo.partner_role) {
        merged.title = cnpjInfo.partner_role;
      }
    }

    if (!merged.linkedin_url && merged.scraped_linkedin_url?.trim()) {
      merged.linkedin_url = merged.scraped_linkedin_url.trim();
    }

    return merged;
  });

  return enriched.filter((item): item is LeadRecord => item !== null);
}
