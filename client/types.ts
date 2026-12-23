export interface LeadRecord {
  company_name: string;
  raw_website?: string | null;
  raw_website_type?: string;
  category?: string | null;
  city?: string | null;
  state?: string | null;
  full_address?: string | null;
  domain?: string | null;
  has_ssl?: boolean;
  site_is_alive?: boolean;
  site_health?: string;
  site_details?: string;
  phone?: string | null;
  phone_e164?: string | null;
  phone_type?: string;
  is_whatsapp_likely?: boolean;
  whatsapp?: string | null;
  cnpj?: string | null;
  razao_social?: string | null;
  cnae?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  title?: string | null;
  seniority?: string | null;
  email?: string | null;
  email_status?: string | null;
  email_source?: string | null;
  scraped_emails?: string;
  linkedin_url?: string | null;
  social_url?: string | null;
  facebook_url?: string | null;
  place_id?: string | null;
  digital_status?: string;
  commercial_diagnosis?: string;
  opportunity_score?: number;
  lead_score?: number;
}

export type CRMStatus = 'pronto' | 'contatado' | 'em_conversa' | 'convertido' | 'descartado';

export interface CRMLead {
  id: number;
  place_id: string;
  company_name: string;
  category: string;
  city: string;
  state: string;
  full_address: string;
  domain: string;
  raw_website: string;
  phone: string;
  phone_e164: string;
  phone_type: string;
  whatsapp_url: string;
  email: string;
  cnpj: string;
  razao_social: string;
  cnae: string;
  contact_name: string;
  contact_title: string;
  social_url: string;
  facebook_url: string;
  has_ssl: number;
  site_health: string;
  site_details: string;
  digital_status: string;
  commercial_diagnosis: string;
  opportunity_score: number;
  lead_score: number;
  status: CRMStatus;
  campaign_name: string;
  opening_message: string;
  followup_message: string;
  followup_count: number;
  last_contacted_at: string | null;
  followup_due_at: string | null;
}

export interface SafeModeStatus {
  can_send: boolean;
  sent_today: number;
  daily_limit: number;
  remaining_today: number;
  in_business_hours: boolean;
  cooldown_remaining_sec: number;
  recommended_next_delay_sec: number;
  warnings: string[];
}

export interface NicheMetricRow {
  category: string;
  city: string;
  extracted: number;
  with_whatsapp: number;
  contacted: number;
  replied: number;
  converted: number;
  avg_opportunity_score: number;
  send_rate_pct: number;
  reply_rate_pct: number;
}

export interface SavedExportMeta {
  filename: string;
  createdAt: string;
  count: number;
}

export interface BootstrapData {
  version: string;
  defaultQueries: string;
  defaultOfferPitch: string;
  warmupPresets: Record<string, { label: string; daily_limit: number }>;
  crmStatuses: CRMStatus[];
  crmStatusLabels: Record<CRMStatus, string>;
  hasOutscraperKey: boolean;
  availableProviders: { gemini: boolean; groq: boolean };
  savedExports: SavedExportMeta[];
}

export function buildClientWhatsappLink(phoneE164: string | null | undefined, message: string): string | null {
  if (!phoneE164) return null;
  const digits = String(phoneE164).replace(/\D/g, '');
  if (
    digits.length < 10 ||
    digits.startsWith('0800') ||
    digits.startsWith('0300') ||
    digits.startsWith('4004') ||
    digits.startsWith('3003')
  ) {
    return null;
  }
  const encoded = encodeURIComponent((message || '').trim());
  return encoded ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/${digits}`;
}

export function resolveCopilotWaLink(
  leadRow: { phone_type?: string; whatsapp_url?: string; whatsapp?: string | null; phone_e164?: string | null },
  message: string,
  allowLandline = false,
): { url: string | null; reason: string } {
  const phoneType = String(leadRow.phone_type || '').trim().toLowerCase();
  const waSaved = String(leadRow.whatsapp_url || leadRow.whatsapp || '').trim();
  const phoneE164 = leadRow.phone_e164;

  if (phoneType === 'toll_free' || phoneType === 'invalid') {
    return { url: null, reason: 'Telefone inválido ou 0800 (sem WhatsApp)' };
  }

  if (phoneType === 'whatsapp_confirmed' || phoneType === 'mobile_whatsapp_likely' || waSaved) {
    const link = buildClientWhatsappLink(phoneE164, message);
    if (link) return { url: link, reason: 'ok' };
    const safeWaSaved = normalizeSafeHttpUrl(waSaved, true);
    if (safeWaSaved) return { url: safeWaSaved, reason: 'ok' };
  }

  if (phoneType === 'landline') {
    if (allowLandline) {
      return { url: buildClientWhatsappLink(phoneE164, message), reason: 'landline_override' };
    }
    return { url: null, reason: "Telefone fixo (marque 'Permitir fixo' para tentar WhatsApp Business)" };
  }

  return { url: null, reason: 'Sem WhatsApp válido' };
}

export interface SiteAuditResult {
  input_url: string;
  checked_url: string;
  final_url: string | null;
  domain: string | null;
  is_reachable: boolean;
  http_status: number | null;
  response_time_ms: number;
  https_supported: boolean;
  http_only: boolean;
  redirected_to_social: boolean;
  redirect_count: number;
  page_title: string;
  site_health: 'no_website' | 'online_relevant' | 'irrelevant_content' | 'redirected_social' | 'offline';
  digital_status:
    | 'sem_site'
    | 'apenas_agregador'
    | 'site_fora_do_ar'
    | 'site_irrelevante'
    | 'site_sem_ssl'
    | 'site_desatualizado'
    | 'site_ok';
  is_outdated: boolean;
  has_mobile_viewport: boolean;
  copyright_year: number | null;
  last_modified: string | null;
  outdated_signals: string[];
  site_details: string;
  summary: string;
  error_detail: string | null;
  checked_at: string;
}

export interface SiteVerifyTarget {
  url: string;
  companyName?: string;
  leadId?: number;
  digitalStatus?: string;
}

export function normalizeSafeHttpUrl(
  raw: string | null | undefined,
  preferHttps = true,
): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === 'nan' || trimmed.toLowerCase() === 'none') {
    return null;
  }

  const hasScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed);
  if (hasScheme && !/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `${preferHttps ? 'https' : 'http'}://${trimmed.replace(/^\/+/, '')}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function resolveLeadWebsite(lead: {
  raw_website?: string | null;
  domain?: string | null;
  has_ssl?: boolean | number;
  social_url?: string | null;
  raw_website_type?: string;
}): {
  url: string | null;
  displayUrl: string;
  kind: 'website' | 'social' | 'none';
} {
  const preferHttps = Boolean(lead.has_ssl);
  const safeRaw = normalizeSafeHttpUrl(lead.raw_website, preferHttps);
  const safeDomain = normalizeSafeHttpUrl(lead.domain, preferHttps);
  const safeSocial = normalizeSafeHttpUrl(lead.social_url, true);

  if (lead.domain && safeDomain) {
    const chosen = safeRaw || safeDomain;
    return {
      url: chosen,
      displayUrl: chosen.replace(/\/$/, ''),
      kind: 'website',
    };
  }

  if (safeRaw) {
    const isSocial = lead.raw_website_type === 'aggregator_only';
    return {
      url: safeRaw,
      displayUrl: safeRaw.replace(/\/$/, ''),
      kind: isSocial ? 'social' : 'website',
    };
  }

  if (safeSocial) {
    return {
      url: safeSocial,
      displayUrl: safeSocial.replace(/\/$/, ''),
      kind: 'social',
    };
  }

  return {
    url: null,
    displayUrl: '',
    kind: 'none',
  };
}

export function formatDigitalStatusLabel(status: string | undefined): string {
  switch (status) {
    case 'sem_site':
      return 'Sem site';
    case 'apenas_agregador':
      return 'Apenas rede/agregador';
    case 'site_fora_do_ar':
      return 'Site fora do ar';
    case 'site_irrelevante':
      return 'Site irrelevante';
    case 'site_sem_ssl':
      return 'Sem SSL (HTTP)';
    case 'site_desatualizado':
      return 'Site desatualizado';
    case 'site_ok':
      return 'Site ativo (HTTPS)';
    default:
      return status || 'Não avaliado';
  }
}

export interface LeadQualificationDecision {
  ready_to_prospect: {
    yes_probability: number;
    confidence: number;
    recommended: boolean;
  };
  best_angle: {
    angle_id: string;
    angle_label: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
  commercial_urgency: {
    score: number;
    normalized_pct: number;
    level_label: string;
    confidence: number;
  };
}

export interface SearchIntelResult {
  summary_markdown: string;
  web_sources: Array<{ uri: string; title: string }>;
}

export interface MapsPlaceLink {
  uri: string;
  title: string;
  review_snippets: Array<{ uri?: string; title?: string; text?: string }>;
}

export interface MapsDiscoverResult {
  summary_markdown: string;
  places: MapsPlaceLink[];
}

export interface SemanticMatchRow {
  id: string;
  company_name: string;
  similarity_pct: number;
  category: string;
  city: string;
  digital_status: string;
}

export interface DocumentAnalysisResult {
  summary: string;
  suggested_pitch: string;
  key_points: string[];
  target_niches: string[];
  answer: string;
}

export interface AudioTranscriptionResult {
  transcript: string;
  suggested_reply: string | null;
}

export interface ChatTurnMessage {
  role: 'user' | 'model';
  text: string;
}

export type DigitalStatusFilterKey =
  | 'sem_site'
  | 'site_sem_ssl'
  | 'site_fora_do_ar'
  | 'site_desatualizado'
  | 'site_irrelevante'
  | 'apenas_agregador'
  | 'site_ok';

export interface WorkspaceFilters {
  searchTerm: string;
  siteStatuses: DigitalStatusFilterKey[];
  scoreMin: number;
  scoreMax: number;
  onlyWhatsapp: boolean;
}

export const DEFAULT_WORKSPACE_FILTERS: WorkspaceFilters = {
  searchTerm: '',
  siteStatuses: [],
  scoreMin: 0,
  scoreMax: 100,
  onlyWhatsapp: false,
};

export const DIGITAL_PAIN_STATUSES: DigitalStatusFilterKey[] = [
  'sem_site',
  'site_sem_ssl',
  'site_fora_do_ar',
  'site_desatualizado',
  'site_irrelevante',
  'apenas_agregador',
];

export interface SiteStatusFilterOption {
  key: DigitalStatusFilterKey;
  label: string;
  shortLabel: string;
  dotClass: string;
  activeClass: string;
}

export const SITE_STATUS_FILTER_OPTIONS: SiteStatusFilterOption[] = [
  {
    key: 'sem_site',
    label: 'Sem site',
    shortLabel: 'Sem site',
    dotClass: 'bg-sky-400',
    activeClass: 'border-sky-400/50 bg-sky-500/15 text-sky-200',
  },
  {
    key: 'site_sem_ssl',
    label: 'SSL inválido / HTTP',
    shortLabel: 'SSL inválido',
    dotClass: 'bg-amber-400',
    activeClass: 'border-amber-400/50 bg-amber-500/15 text-amber-200',
  },
  {
    key: 'site_fora_do_ar',
    label: 'Inativo / Fora do ar',
    shortLabel: 'Inativo',
    dotClass: 'bg-rose-400',
    activeClass: 'border-rose-400/50 bg-rose-500/15 text-rose-200',
  },
  {
    key: 'site_desatualizado',
    label: 'Desatualizado',
    shortLabel: 'Desatualizado',
    dotClass: 'bg-orange-400',
    activeClass: 'border-orange-400/50 bg-orange-500/15 text-orange-200',
  },
  {
    key: 'site_irrelevante',
    label: 'Irrelevante / Estacionado',
    shortLabel: 'Irrelevante',
    dotClass: 'bg-yellow-400',
    activeClass: 'border-yellow-400/50 bg-yellow-500/15 text-yellow-200',
  },
  {
    key: 'apenas_agregador',
    label: 'Apenas rede social',
    shortLabel: 'Agregador',
    dotClass: 'bg-indigo-400',
    activeClass: 'border-indigo-400/50 bg-indigo-500/15 text-indigo-200',
  },
  {
    key: 'site_ok',
    label: 'Site ativo (HTTPS)',
    shortLabel: 'Ativo (HTTPS)',
    dotClass: 'bg-emerald-400',
    activeClass: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200',
  },
];

export type FilterableLead = {
  company_name?: string | null;
  category?: string | null;
  city?: string | null;
  state?: string | null;
  domain?: string | null;
  raw_website?: string | null;
  cnpj?: string | null;
  campaign_name?: string | null;
  digital_status?: string | null;
  commercial_diagnosis?: string | null;
  site_details?: string | null;
  has_ssl?: boolean | number | null;
  site_is_alive?: boolean | null;
  opportunity_score?: number | null;
  lead_score?: number | null;
  whatsapp?: string | null;
  whatsapp_url?: string | null;
  phone_type?: string | null;
};

export function hasLeadWhatsapp(lead: FilterableLead): boolean {
  const wa = String(lead.whatsapp || lead.whatsapp_url || '').trim();
  if (wa && wa.toLowerCase() !== 'nan') return true;
  const pt = String(lead.phone_type || '').trim().toLowerCase();
  return pt === 'whatsapp_confirmed' || pt === 'mobile_whatsapp_likely';
}

export function resolveLeadStatusKey(lead: FilterableLead): DigitalStatusFilterKey | null {
  const raw = String(lead.digital_status || '').trim();
  if (
    raw === 'sem_site' ||
    raw === 'site_sem_ssl' ||
    raw === 'site_fora_do_ar' ||
    raw === 'site_desatualizado' ||
    raw === 'site_irrelevante' ||
    raw === 'apenas_agregador' ||
    raw === 'site_ok'
  ) {
    return raw;
  }
  if (!lead.domain && !lead.raw_website) return 'sem_site';
  if (lead.site_is_alive === false) return 'site_fora_do_ar';
  if (lead.has_ssl === false || lead.has_ssl === 0) return 'site_sem_ssl';
  return null;
}

export function getLeadCommercialScore(lead: FilterableLead): number {
  const raw = lead.opportunity_score ?? lead.lead_score ?? 0;
  return Number.isFinite(raw) ? raw : 0;
}

export function countActiveWorkspaceFilters(filters: WorkspaceFilters): number {
  let count = 0;
  if (filters.searchTerm.trim()) count += 1;
  if (filters.siteStatuses.length > 0) count += 1;
  if (filters.scoreMin > 0 || filters.scoreMax < 100) count += 1;
  if (filters.onlyWhatsapp) count += 1;
  return count;
}

export function matchesWorkspaceFilters(lead: FilterableLead, filters: WorkspaceFilters): boolean {
  const score = getLeadCommercialScore(lead);
  if (score < filters.scoreMin || score > filters.scoreMax) {
    return false;
  }

  if (filters.siteStatuses.length > 0) {
    const resolved = resolveLeadStatusKey(lead);
    const directMatch = resolved !== null && filters.siteStatuses.includes(resolved);
    const sslFallbackMatch =
      filters.siteStatuses.includes('site_sem_ssl') &&
      resolved !== 'sem_site' &&
      resolved !== 'apenas_agregador' &&
      resolved !== 'site_fora_do_ar' &&
      (lead.has_ssl === false || lead.has_ssl === 0);

    if (!directMatch && !sslFallbackMatch) {
      return false;
    }
  }

  if (filters.onlyWhatsapp && !hasLeadWhatsapp(lead)) {
    return false;
  }

  const term = filters.searchTerm.trim().toLowerCase();
  if (term) {
    const hay = [
      lead.company_name,
      lead.category,
      lead.city,
      lead.state,
      lead.domain,
      lead.raw_website,
      lead.digital_status,
      lead.commercial_diagnosis,
      lead.site_details,
      lead.cnpj,
      lead.campaign_name,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    if (!hay.includes(term)) {
      return false;
    }
  }

  return true;
}



