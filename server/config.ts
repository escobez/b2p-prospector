import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export const APP_VERSION = '2.1.0-beta';

export const IGNORED_DOMAINS: readonly string[] = [
  'instagram.com',
  'instagr.am',
  'facebook.com',
  'fb.com',
  'fb.me',
  'linkedin.com',
  'linktr.ee',
  'linktree.com',
  'wa.me',
  'api.whatsapp.com',
  'whatsapp.com',
  'bit.ly',
  'ifood.com.br',
  'rappi.com.br',
  'ubereats.com',
  'youtube.com',
  'youtu.be',
  'tiktok.com',
  'twitter.com',
  'x.com',
  't.me',
  'telegram.me',
  'goo.gl',
  'g.page',
  'beacons.ai',
  'bio.link',
  'carrd.co',
];

export const TARGET_SENIORITIES: readonly string[] = [
  'owner',
  'founder',
  'c_suite',
  'partner',
  'director',
];

export const TARGET_TITLES: readonly string[] = [
  'CEO',
  'Founder',
  'Co-Founder',
  'Owner',
  'Sócio',
  'Sócia',
  'Diretor',
  'Diretora',
  'Presidente',
];

export const EXPORT_COLUMNS: readonly string[] = [
  'opportunity_score',
  'lead_score',
  'digital_status',
  'commercial_diagnosis',
  'site_health',
  'site_details',
  'company_name',
  'razao_social',
  'cnae',
  'category',
  'city',
  'state',
  'full_address',
  'domain',
  'has_ssl',
  'phone',
  'phone_e164',
  'phone_type',
  'whatsapp',
  'cnpj',
  'first_name',
  'last_name',
  'title',
  'seniority',
  'email',
  'email_status',
  'email_source',
  'scraped_emails',
  'linkedin_url',
  'social_url',
  'facebook_url',
  'place_id',
];

export interface PipelineConfig {
  outscraperApiKey: string | null;
  apolloApiKey: string | null;
  millionverifierApiKey: string | null;
  geminiApiKey: string | null;
  geminiModel: string;
  groqApiKey: string | null;
  groqModel: string;
  ollamaUrl: string;
  ollamaModel: string;
  defaultSource: 'auto' | 'outscraper' | 'overpass';
  defaultProspectingMode: 'local' | 'corporate';
  defaultFollowupHours: number;
  defaultMaxFollowups: number;
  maxWorkersHttp: number;
  maxWorkersApi: number;
  apiRateLimitPerSec: number;
  brasilapiRateLimitPerSec: number;
  httpTimeoutMs: number;
  apiTimeoutMs: number;
  cacheTtlDays: number;
  allowCatchAll: boolean;
  scrapeSiteContacts: boolean;
  enableCnpjEnrichment: boolean;
}

export function getPipelineConfig(): PipelineConfig {
  return {
    outscraperApiKey: process.env.OUTSCRAPER_API_KEY || null,
    apolloApiKey: process.env.APOLLO_API_KEY || null,
    millionverifierApiKey: process.env.MILLIONVERIFIER_API_KEY || null,
    geminiApiKey: process.env.GEMINI_API_KEY || null,
    geminiModel: process.env.GEMINI_MODEL || 'gemini-4-hydrogen',
    groqApiKey: process.env.GROQ_API_KEY || null,
    groqModel: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
    ollamaUrl: process.env.OLLAMA_URL || 'http://localhost:11434',
    ollamaModel: process.env.OLLAMA_MODEL || 'llama3.2',
    defaultSource: 'auto',
    defaultProspectingMode: 'local',
    defaultFollowupHours: 48,
    defaultMaxFollowups: 2,
    maxWorkersHttp: 16,
    maxWorkersApi: 5,
    apiRateLimitPerSec: 4.0,
    brasilapiRateLimitPerSec: 0.35,
    httpTimeoutMs: 6000,
    apiTimeoutMs: 15000,
    cacheTtlDays: 30,
    allowCatchAll: false,
    scrapeSiteContacts: true,
    enableCnpjEnrichment: true,
  };
}

export function loadDefaultQueries(): string {
  const exampleFile = path.resolve(process.cwd(), 'queries.example.txt');
  if (fs.existsSync(exampleFile)) {
    return fs.readFileSync(exampleFile, 'utf-8').trim();
  }
  return 'Clínicas Odontológicas em Campinas, SP\nOficinas Mecânicas em São Paulo, SP';
}
