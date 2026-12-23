import * as XLSX from 'xlsx';
import { PipelineCache, sharedPipelineCache } from './cache.ts';
import { processAndDeduplicate } from './cleaner.ts';
import {
  EXPORT_COLUMNS,
  getPipelineConfig,
  IGNORED_DOMAINS,
  TARGET_SENIORITIES,
  TARGET_TITLES,
} from './config.ts';
import { sharedCRM } from './crmStore.ts';
import { applyCommercialDiagnostics } from './diagnostics.ts';
import { batchEnrich } from './enricher.ts';
import { extractLeads, resolveSource } from './extractor.ts';
import type { LeadRecord, PipelineMetrics } from './types.ts';
import { validateEmails } from './verifier.ts';

export interface SavedExportFile {
  filename: string;
  createdAt: string;
  leads: LeadRecord[];
}

export const savedExportsStore = new Map<string, SavedExportFile>();

function hasText(val: unknown): boolean {
  if (val === null || val === undefined) return false;
  const s = String(val).trim();
  return Boolean(s) && s.toLowerCase() !== 'nan';
}

export function computeLeadScore(row: LeadRecord): number {
  let score = 0;
  if (row.email_status === 'ok') score += 30;
  else if (row.email_status === 'mx_valid') score += 20;
  else if (row.email_status === 'catch_all') score += 15;

  if (row.email_source === 'apollo') score += 20;
  else if (row.email_source === 'site_scrape' || row.email_source === 'maps') score += 10;

  if (hasText(row.title)) score += 15;
  if (hasText(row.whatsapp) || hasText(row.phone)) score += 15;
  if (hasText(row.cnpj) || hasText(row.razao_social)) score += 10;

  const reviews = typeof row.reviews === 'number' ? row.reviews : Number(row.reviews);
  const rating = typeof row.rating === 'number' ? row.rating : Number(row.rating);
  const hasRep = (Number.isFinite(reviews) && reviews >= 10) || (Number.isFinite(rating) && rating >= 4.0);
  if (hasRep) score += 10;

  return Math.min(score, 100);
}

function sortLeads(leads: LeadRecord[]): LeadRecord[] {
  return [...leads].sort((a, b) => {
    const oppDiff = (b.opportunity_score || 0) - (a.opportunity_score || 0);
    if (oppDiff !== 0) return oppDiff;
    const leadDiff = (b.lead_score || 0) - (a.lead_score || 0);
    if (leadDiff !== 0) return leadDiff;
    const stateCmp = String(a.state || '').localeCompare(String(b.state || ''));
    if (stateCmp !== 0) return stateCmp;
    const cityCmp = String(a.city || '').localeCompare(String(b.city || ''));
    if (cityCmp !== 0) return cityCmp;
    return String(a.company_name || '').localeCompare(String(b.company_name || ''));
  });
}

export function buildExportBuffer(leads: LeadRecord[], format: 'xlsx' | 'csv'): Buffer {
  const sorted = sortLeads(leads);
  const rows = sorted.map((lead) => {
    const rec = lead as unknown as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const col of EXPORT_COLUMNS) {
      if (col in rec) {
        const val = rec[col];
        out[col] = val === null || val === undefined ? '' : val;
      }
    }
    return out;
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  if (format === 'csv') {
    const csv = XLSX.utils.sheet_to_csv(ws);
    return Buffer.from('\uFEFF' + csv, 'utf-8');
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Leads_B2B');
  return Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
}

export interface ExecutePipelineOptions {
  queries: string[];
  limitPerQuery?: number;
  outputFilename?: string;
  source?: string;
  skipLiveSiteCheck?: boolean;
  useCache?: boolean;
  allowCatchAll?: boolean;
  cacheTtlDays?: number;
  scrapeSiteContacts?: boolean;
  enableCnpjEnrichment?: boolean;
  mode?: 'local' | 'corporate';
  saveToCrm?: boolean;
  campaignName?: string;
}

export interface PipelineRunResult {
  leads: LeadRecord[];
  metrics: PipelineMetrics;
  outputFilename: string;
  crmStats: { inserted: number; duplicates_blocked: number } | null;
}

export async function executePipeline(options: ExecutePipelineOptions): Promise<PipelineRunResult> {
  const cfg = getPipelineConfig();
  const limitPerQuery = options.limitPerQuery ?? 20;
  const outputFilename = (options.outputFilename || 'leads_b2b_qualificados.xlsx').trim();
  const requestedSource = options.source || cfg.defaultSource;
  const prospectingMode = (options.mode || 'local').trim().toLowerCase() as 'local' | 'corporate';
  const skipLiveSiteCheck = options.skipLiveSiteCheck ?? false;
  const useCache = options.useCache ?? true;
  const ttlDays = options.cacheTtlDays ?? cfg.cacheTtlDays;
  const allowCatchAll = options.allowCatchAll ?? cfg.allowCatchAll;
  const scrapeFlag = options.scrapeSiteContacts ?? cfg.scrapeSiteContacts;
  const cnpjFlag = options.enableCnpjEnrichment ?? cfg.enableCnpjEnrichment;
  const saveToCrm = options.saveToCrm ?? false;
  const campaignName = options.campaignName || 'geral';

  const effectiveSource = resolveSource(requestedSource, cfg.outscraperApiKey);
  const metrics: PipelineMetrics = {
    extracted_count: 0,
    unique_domains_count: 0,
    live_sites_count: 0,
    enriched_count: 0,
    verified_count: 0,
    source_used: effectiveSource,
  };

  const cache = useCache ? (ttlDays === 30 ? sharedPipelineCache : new PipelineCache(ttlDays)) : null;

  const rawLeads = await extractLeads({
    queries: options.queries,
    limitPerQuery,
    source: effectiveSource,
    apiKey: cfg.outscraperApiKey,
    cache,
    timeoutMs: 45000,
    prospectingMode,
  });

  metrics.extracted_count = rawLeads.length;
  if (!rawLeads.length) {
    return { leads: [], metrics, outputFilename, crmStats: null };
  }

  const cleaned = await processAndDeduplicate(rawLeads, {
    cache,
    checkLiveSites: !skipLiveSiteCheck,
    maxWorkers: cfg.maxWorkersHttp,
    timeoutMs: cfg.httpTimeoutMs,
    ignoredDomains: IGNORED_DOMAINS,
    scrapeSiteContacts: scrapeFlag,
    prospectingMode,
  });

  metrics.live_sites_count = cleaned.filter((r) => Boolean(r.site_is_alive)).length;
  metrics.unique_domains_count = new Set(cleaned.map((r) => r.domain).filter(Boolean)).size;
  if (!cleaned.length) {
    return { leads: [], metrics, outputFilename, crmStats: null };
  }

  let validLeads: LeadRecord[];
  if (prospectingMode === 'local') {
    const enriched = await batchEnrich(cleaned, {
      targetTitles: TARGET_TITLES,
      targetSeniorities: TARGET_SENIORITIES,
      apiKey: cfg.apolloApiKey,
      cache,
      timeoutMs: cfg.apiTimeoutMs,
      maxWorkers: cfg.maxWorkersApi,
      rateLimitPerSec: cfg.apiRateLimitPerSec,
      enableCnpjEnrichment: cnpjFlag,
      brasilapiRateLimitPerSec: cfg.brasilapiRateLimitPerSec,
      requireEmail: false,
    });

    const verified = await validateEmails(enriched, {
      apiKey: cfg.millionverifierApiKey,
      cache,
      timeoutMs: cfg.apiTimeoutMs,
      allowCatchAll,
      maxWorkers: cfg.maxWorkersApi,
      keepInvalid: true,
    });

    if (!verified.length) {
      return { leads: [], metrics, outputFilename, crmStats: null };
    }

    validLeads = applyCommercialDiagnostics(verified).map((r) => ({
      ...r,
      lead_score: computeLeadScore(r),
    }));
    metrics.enriched_count = validLeads.filter((r) => Boolean(r.email)).length;
    metrics.verified_count = validLeads.length;
  } else {
    const enriched = await batchEnrich(cleaned, {
      targetTitles: TARGET_TITLES,
      targetSeniorities: TARGET_SENIORITIES,
      apiKey: cfg.apolloApiKey,
      cache,
      timeoutMs: cfg.apiTimeoutMs,
      maxWorkers: cfg.maxWorkersApi,
      rateLimitPerSec: cfg.apiRateLimitPerSec,
      enableCnpjEnrichment: cnpjFlag,
      brasilapiRateLimitPerSec: cfg.brasilapiRateLimitPerSec,
      requireEmail: true,
    });

    metrics.enriched_count = enriched.length;
    if (!enriched.length) {
      return { leads: [], metrics, outputFilename, crmStats: null };
    }

    const verified = await validateEmails(enriched, {
      apiKey: cfg.millionverifierApiKey,
      cache,
      timeoutMs: cfg.apiTimeoutMs,
      allowCatchAll,
      maxWorkers: cfg.maxWorkersApi,
      keepInvalid: false,
    });

    metrics.verified_count = verified.length;
    if (!verified.length) {
      return { leads: [], metrics, outputFilename, crmStats: null };
    }

    validLeads = applyCommercialDiagnostics(verified).map((r) => ({
      ...r,
      lead_score: computeLeadScore(r),
    }));
  }

  const sorted = sortLeads(validLeads);
  savedExportsStore.set(outputFilename, {
    filename: outputFilename,
    createdAt: new Date().toISOString(),
    leads: sorted,
  });

  let crmStats: { inserted: number; duplicates_blocked: number } | null = null;
  if (saveToCrm && sorted.length > 0) {
    crmStats = sharedCRM.upsertLeads(sorted, campaignName);
  }

  return { leads: sorted, metrics, outputFilename, crmStats };
}
