import { parse as parseTld } from 'tldts';
import { PipelineCache } from './cache.ts';
import { IGNORED_DOMAINS } from './config.ts';
import { resolveBestWhatsapp } from './phoneUtils.ts';
import { fetchAndScrapeSite, isSocialOrDirectoryUrl } from './siteScraper.ts';
import type { LeadRecord, SiteScrapeResult } from './types.ts';

function extractRootDomain(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  let cleaned = url.trim().toLowerCase();
  if (!cleaned) return null;
  if (!cleaned.startsWith('http://') && !cleaned.startsWith('https://')) {
    cleaned = `http://${cleaned}`;
  }
  const parsed = parseTld(cleaned);
  return parsed.domain || null;
}

function isWhatsappUrl(url: unknown): boolean {
  if (!url || typeof url !== 'string') return false;
  const lowered = url.trim().toLowerCase();
  return (
    lowered.includes('wa.me/') ||
    lowered.includes('api.whatsapp.com') ||
    lowered.includes('web.whatsapp.com') ||
    lowered.includes('whatsapp.com') ||
    lowered.startsWith('whatsapp://')
  );
}

export function cleanAndExtractDomain(
  url: string | null | undefined,
  ignoredDomains: readonly string[] = IGNORED_DOMAINS,
): string | null {
  if (isSocialOrDirectoryUrl(url, ignoredDomains)) return null;
  const rootDomain = extractRootDomain(url);
  if (!rootDomain || ignoredDomains.includes(rootDomain)) return null;
  return rootDomain;
}

export function normalizeTextKey(val: unknown): string {
  if (val === null || val === undefined) return '';
  const decomposed = String(val).trim().toLowerCase().normalize('NFKD');
  const ascii = decomposed.replace(/[\u0300-\u036f]/g, '');
  return ascii.replace(/[^a-z0-9]+/g, '');
}

function cleanStr(val: unknown): string {
  if (val === null || val === undefined) return '';
  const text = String(val).trim();
  return text.toLowerCase() === 'nan' || text.toLowerCase() === 'none' ? '' : text;
}

export async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runner(): Promise<void> {
    while (true) {
      const idx = nextIndex;
      nextIndex += 1;
      if (idx >= items.length) break;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const workers = Array.from({ length: Math.max(1, Math.min(concurrency, items.length)) }, () => runner());
  await Promise.all(workers);
  return results;
}

async function checkDomainsParallel(
  domains: string[],
  cache: PipelineCache | null,
  maxWorkers: number,
  timeoutMs: number,
  scrapeSiteContacts: boolean,
  ignoredDomains: readonly string[] = IGNORED_DOMAINS,
): Promise<Map<string, SiteScrapeResult>> {
  const results = new Map<string, SiteScrapeResult>();
  const toCheck: string[] = [];

  for (const domain of domains) {
    if (cache) {
      const cachedMeta = cache.getSiteMeta(domain);
      if (cachedMeta) {
        const cachedAlive = Boolean(cachedMeta.is_alive);
        const cachedContacts = cachedAlive && scrapeSiteContacts ? cache.getSiteContacts(domain) : null;
        if (!cachedAlive || !scrapeSiteContacts || cachedContacts) {
          const c = cachedContacts || {};
          results.set(domain, {
            is_alive: cachedAlive,
            has_ssl: Boolean(c.has_ssl ?? cachedMeta.has_ssl),
            site_health: ((c.site_health as string) ||
              cachedMeta.site_health ||
              (cachedAlive ? 'online_relevant' : 'offline')) as SiteScrapeResult['site_health'],
            site_details: String(c.site_details ?? cachedMeta.site_details ?? ''),
            redirected_social_url: (c.redirected_social_url as string | null) ?? cachedMeta.redirected_social_url,
            scraped_emails: (c.scraped_emails as string[]) || [],
            whatsapp: (c.whatsapp as string | null) ?? null,
            linkedin_url: (c.linkedin_url as string | null) ?? null,
            instagram_url: (c.instagram_url as string | null) ?? null,
            facebook_url: (c.facebook_url as string | null) ?? null,
            cnpj: (c.cnpj as string | null) ?? null,
          });
          continue;
        }
      }
    }
    toCheck.push(domain);
  }

  if (toCheck.length === 0) return results;

  await runWithConcurrency(toCheck, maxWorkers, async (domain) => {
    let siteInfo: SiteScrapeResult;
    try {
      siteInfo = await fetchAndScrapeSite(domain, timeoutMs, scrapeSiteContacts, ignoredDomains);
    } catch {
      siteInfo = {
        is_alive: false,
        has_ssl: false,
        site_health: 'offline',
        site_details: 'Erro inesperado na verificação',
        redirected_social_url: null,
        scraped_emails: [],
        whatsapp: null,
        linkedin_url: null,
        instagram_url: null,
        facebook_url: null,
        cnpj: null,
      };
    }

    results.set(domain, siteInfo);
    if (cache) {
      cache.setSiteStatus(
        domain,
        siteInfo.is_alive,
        siteInfo.has_ssl,
        siteInfo.site_health,
        siteInfo.site_details,
        siteInfo.redirected_social_url,
      );
      if (siteInfo.is_alive && scrapeSiteContacts) {
        cache.setSiteContacts(domain, { ...siteInfo });
      }
    }
  });

  return results;
}

export function deduplicateLeads(leads: LeadRecord[]): LeadRecord[] {
  const seenPlaceIds = new Set<string>();
  const seenPhones = new Set<string>();
  const seenDomains = new Set<string>();
  const seenCnpjs = new Set<string>();
  const seenNameCity = new Set<string>();
  const kept: LeadRecord[] = [];

  for (const row of leads) {
    const placeId = cleanStr(row.place_id);
    const phoneE164 = cleanStr(row.phone_e164);
    const domain = cleanStr(row.domain).toLowerCase();
    const cnpj = cleanStr(row.cnpj).replace(/\D/g, '');
    const nameKey = normalizeTextKey(row.company_name);
    const cityKey = normalizeTextKey(row.city);
    const nameCityKey = nameKey ? `${nameKey}::${cityKey}` : '';

    if (placeId && seenPlaceIds.has(placeId)) continue;
    if (phoneE164 && seenPhones.has(phoneE164)) continue;
    if (domain && seenDomains.has(domain)) continue;
    if (cnpj.length === 14 && seenCnpjs.has(cnpj)) continue;
    if (nameCityKey && seenNameCity.has(nameCityKey)) continue;

    if (placeId) seenPlaceIds.add(placeId);
    if (phoneE164) seenPhones.add(phoneE164);
    if (domain) seenDomains.add(domain);
    if (cnpj.length === 14) seenCnpjs.add(cnpj);
    if (nameCityKey) seenNameCity.add(nameCityKey);

    kept.push(row);
  }

  return kept;
}

export async function processAndDeduplicate(
  rawLeads: LeadRecord[],
  options: {
    cache?: PipelineCache | null;
    checkLiveSites?: boolean;
    maxWorkers?: number;
    timeoutMs?: number;
    ignoredDomains?: readonly string[];
    scrapeSiteContacts?: boolean;
    prospectingMode?: string;
  } = {},
): Promise<LeadRecord[]> {
  if (!rawLeads.length) return [];

  const {
    cache = null,
    checkLiveSites = true,
    maxWorkers = 16,
    timeoutMs = 6000,
    ignoredDomains = IGNORED_DOMAINS,
    scrapeSiteContacts = true,
    prospectingMode = 'corporate',
  } = options;

  const isLocalMode = prospectingMode.trim().toLowerCase() === 'local';

  let cleaned: LeadRecord[] = rawLeads.map((item) => {
    const rawUrl = item.raw_website ?? null;
    let rawWebsiteType: LeadRecord['raw_website_type'] = 'none';
    let socialUrl: string | null = null;
    if (typeof rawUrl === 'string' && rawUrl.trim()) {
      if (isSocialOrDirectoryUrl(rawUrl, ignoredDomains)) {
        rawWebsiteType = 'aggregator_only';
        socialUrl = rawUrl.trim();
      } else if (extractRootDomain(rawUrl)) {
        rawWebsiteType = 'corporate_domain';
      }
    }

    const domain = cleanAndExtractDomain(rawUrl, ignoredDomains);
    const osmIg = cleanStr(item.osm_instagram) || null;
    const osmFb = cleanStr(item.osm_facebook) || null;

    return {
      ...item,
      raw_website_type: rawWebsiteType,
      social_url: socialUrl || osmIg,
      facebook_url: item.facebook_url || osmFb,
      domain,
      whatsapp: null,
      scraped_emails: '',
      cnpj: null,
      scraped_linkedin_url: null,
      site_is_alive: false,
      has_ssl: false,
      site_health: 'no_website',
      site_details: '',
    };
  });

  if (!isLocalMode) {
    const seen = new Set<string>();
    cleaned = cleaned.filter((r) => {
      if (!r.domain) return false;
      if (seen.has(r.domain)) return false;
      seen.add(r.domain);
      return true;
    });
  }

  const domainsToCheck = Array.from(new Set(cleaned.map((r) => r.domain).filter((d): d is string => Boolean(d))));

  if (checkLiveSites && domainsToCheck.length > 0) {
    const siteMap = await checkDomainsParallel(
      domainsToCheck,
      cache,
      maxWorkers,
      timeoutMs,
      scrapeSiteContacts,
      ignoredDomains,
    );

    cleaned = cleaned.map((row) => {
      const dom = row.domain;
      if (!dom) return row;
      const info = siteMap.get(dom);
      if (!info) return row;

      if (info.site_health === 'redirected_social') {
        return {
          ...row,
          site_is_alive: false,
          has_ssl: info.has_ssl,
          site_health: 'redirected_social',
          site_details: info.site_details,
          raw_website_type: 'aggregator_only',
          social_url: info.redirected_social_url || row.social_url,
          domain: null,
        };
      }

      return {
        ...row,
        site_is_alive: info.is_alive,
        has_ssl: info.has_ssl,
        site_health: info.site_health,
        site_details: info.site_details,
        whatsapp: info.whatsapp,
        scraped_emails: info.scraped_emails.join(', '),
        cnpj: info.cnpj,
        scraped_linkedin_url: info.linkedin_url,
        facebook_url: row.facebook_url || info.facebook_url,
        social_url: row.social_url || info.instagram_url,
      };
    });

    if (!isLocalMode) {
      cleaned = cleaned.filter((r) => Boolean(r.site_is_alive));
    }
  } else if (!checkLiveSites) {
    cleaned = cleaned.map((row) => ({
      ...row,
      site_is_alive: Boolean(row.domain),
      site_health: row.domain ? 'online_relevant' : 'no_website',
    }));
  }

  cleaned = cleaned.map((row) => {
    let candidateWa = row.whatsapp;
    if (!candidateWa && isWhatsappUrl(row.social_url)) {
      candidateWa = row.social_url || null;
    }
    if (!candidateWa && typeof row.osm_whatsapp === 'string' && row.osm_whatsapp.trim()) {
      candidateWa = row.osm_whatsapp.trim();
    }
    const phoneInfo = resolveBestWhatsapp(candidateWa, row.phone);
    return {
      ...row,
      phone_e164: phoneInfo.phone_e164,
      phone_type: phoneInfo.phone_type,
      is_whatsapp_likely: phoneInfo.is_whatsapp_likely,
      whatsapp: phoneInfo.whatsapp_url,
    };
  });

  if (isLocalMode) {
    cleaned = deduplicateLeads(cleaned);
  }

  return cleaned;
}
