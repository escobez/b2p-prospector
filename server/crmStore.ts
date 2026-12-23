import { normalizeTextKey } from './cleaner.ts';
import type { LeadRecord } from './types.ts';

export const CRM_STATUSES = ['pronto', 'contatado', 'em_conversa', 'convertido', 'descartado'] as const;
export type CRMStatus = (typeof CRM_STATUSES)[number];

export const CRM_STATUS_LABELS: Record<CRMStatus, string> = {
  pronto: 'Pronto para envio',
  contatado: 'Contatado',
  em_conversa: 'Em conversa',
  convertido: 'Convertido',
  descartado: 'Descartado',
};

export interface CRMLead {
  id: number;
  place_id: string;
  dedup_key: string;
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
  rating: number | null;
  reviews: number | null;
  lat: number | null;
  lon: number | null;
  status: CRMStatus;
  campaign_name: string;
  opening_message: string;
  followup_message: string;
  followup_count: number;
  last_contacted_at: string | null;
  followup_due_at: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface OutreachEvent {
  id: number;
  lead_id: number;
  event_type: 'first_contact' | 'followup';
  channel: 'whatsapp';
  message_text: string;
  provider_used: string;
  created_at: string;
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

const MERGEABLE_TEXT_FIELDS: (keyof CRMLead)[] = [
  'place_id',
  'category',
  'city',
  'state',
  'full_address',
  'domain',
  'raw_website',
  'phone',
  'phone_e164',
  'whatsapp_url',
  'email',
  'cnpj',
  'razao_social',
  'cnae',
  'contact_name',
  'contact_title',
  'social_url',
  'facebook_url',
  'site_health',
  'site_details',
];

function safeStr(val: unknown): string {
  if (val === null || val === undefined) return '';
  const s = String(val).trim();
  return s.toLowerCase() === 'nan' || s.toLowerCase() === 'none' ? '' : s;
}

function safeInt(val: unknown, def = 0): number {
  if (val === null || val === undefined || val === '') return def;
  const n = Number(val);
  return Number.isFinite(n) ? Math.trunc(n) : def;
}

function safeFloat(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function composeContactName(row: Record<string, unknown>): string {
  const existing = safeStr(row.contact_name);
  if (existing) return existing;
  const first = safeStr(row.first_name);
  const last = safeStr(row.last_name);
  return `${first} ${last}`.trim();
}

function toIsoLocal(date: Date): string {
  return `${date.toISOString().slice(0, 19)}Z`;
}

export class InMemoryCRMStore {
  private leads = new Map<number, CRMLead>();
  private events: OutreachEvent[] = [];
  private nextLeadId = 1;
  private nextEventId = 1;

  private findDuplicateId(
    placeId: string,
    phoneE164: string,
    domain: string,
    cnpjDigits: string,
    dedupKey: string,
  ): number | null {
    for (const lead of this.leads.values()) {
      if (placeId && lead.place_id === placeId) return lead.id;
      if (phoneE164 && lead.phone_e164 === phoneE164) return lead.id;
      if (domain && lead.domain === domain) return lead.id;
      if (cnpjDigits.length === 14 && lead.cnpj === cnpjDigits) return lead.id;
      if (dedupKey && lead.dedup_key === dedupKey) return lead.id;
    }
    return null;
  }

  private mergeMissingFields(leadId: number, incoming: Partial<CRMLead>, nowIso: string): void {
    const current = this.leads.get(leadId);
    if (!current) return;

    let changed = false;
    for (const field of MERGEABLE_TEXT_FIELDS) {
      const curVal = safeStr(current[field]);
      const newVal = safeStr(incoming[field]);
      if (!curVal && newVal) {
        (current as unknown as Record<string, unknown>)[field] = newVal;
        changed = true;
      }
    }

    if (incoming.whatsapp_url && !safeStr(current.whatsapp_url)) {
      current.phone_type = incoming.phone_type || 'whatsapp_confirmed';
      changed = true;
    }

    for (const scoreCol of ['opportunity_score', 'lead_score'] as const) {
      const newScore = safeInt(incoming[scoreCol], 0);
      if (newScore > current[scoreCol]) {
        current[scoreCol] = newScore;
        changed = true;
      }
    }

    if (changed) {
      current.updated_at = nowIso;
    }
  }

  upsertLeads(rows: LeadRecord[], campaignName = 'geral'): { inserted: number; duplicates_blocked: number } {
    if (!rows.length) return { inserted: 0, duplicates_blocked: 0 };

    let inserted = 0;
    let duplicatesBlocked = 0;
    const nowIso = toIsoLocal(new Date());

    for (const row of rows) {
      const rec = row as unknown as Record<string, unknown>;
      const companyName = safeStr(rec.company_name) || 'Sem nome';
      const city = safeStr(rec.city);
      const nameKey = normalizeTextKey(companyName);
      const dedupKey = nameKey ? `${nameKey}::${normalizeTextKey(city)}` : '';
      const placeId = safeStr(rec.place_id);
      const phoneE164 = safeStr(rec.phone_e164);
      const domain = safeStr(rec.domain).toLowerCase();
      const cnpjDigits = safeStr(rec.cnpj).replace(/\D/g, '');

      const payload: Partial<CRMLead> = {
        place_id: placeId,
        category: safeStr(rec.category),
        city,
        state: safeStr(rec.state),
        full_address: safeStr(rec.full_address),
        domain,
        raw_website: safeStr(rec.raw_website),
        phone: safeStr(rec.phone),
        phone_e164: phoneE164,
        phone_type: safeStr(rec.phone_type) || 'invalid',
        whatsapp_url: safeStr(rec.whatsapp || rec.whatsapp_url),
        email: safeStr(rec.email),
        cnpj: cnpjDigits,
        razao_social: safeStr(rec.razao_social),
        cnae: safeStr(rec.cnae),
        contact_name: composeContactName(rec),
        contact_title: safeStr(rec.title || rec.contact_title),
        social_url: safeStr(rec.social_url),
        facebook_url: safeStr(rec.facebook_url),
        site_health: safeStr(rec.site_health),
        site_details: safeStr(rec.site_details),
        opportunity_score: safeInt(rec.opportunity_score, 0),
        lead_score: safeInt(rec.lead_score, 0),
      };

      const existingId = this.findDuplicateId(placeId, phoneE164, domain, cnpjDigits, dedupKey);
      if (existingId !== null) {
        this.mergeMissingFields(existingId, payload, nowIso);
        duplicatesBlocked += 1;
        continue;
      }

      const reviewsRaw = safeFloat(rec.reviews);
      const id = this.nextLeadId++;
      const lead: CRMLead = {
        id,
        place_id: placeId,
        dedup_key: dedupKey,
        company_name: companyName,
        category: payload.category || '',
        city,
        state: payload.state || '',
        full_address: payload.full_address || '',
        domain,
        raw_website: payload.raw_website || '',
        phone: payload.phone || '',
        phone_e164: phoneE164,
        phone_type: payload.phone_type || 'invalid',
        whatsapp_url: payload.whatsapp_url || '',
        email: payload.email || '',
        cnpj: cnpjDigits,
        razao_social: payload.razao_social || '',
        cnae: payload.cnae || '',
        contact_name: payload.contact_name || '',
        contact_title: payload.contact_title || '',
        social_url: payload.social_url || '',
        facebook_url: payload.facebook_url || '',
        has_ssl: rec.has_ssl ? 1 : 0,
        site_health: payload.site_health || '',
        site_details: payload.site_details || '',
        digital_status: safeStr(rec.digital_status) || 'sem_site',
        commercial_diagnosis: safeStr(rec.commercial_diagnosis),
        opportunity_score: payload.opportunity_score || 0,
        lead_score: payload.lead_score || 0,
        rating: safeFloat(rec.rating),
        reviews: reviewsRaw !== null ? Math.trunc(reviewsRaw) : null,
        lat: safeFloat(rec.lat),
        lon: safeFloat(rec.lon),
        status: 'pronto',
        campaign_name: campaignName.trim() || 'geral',
        opening_message: '',
        followup_message: '',
        followup_count: 0,
        last_contacted_at: null,
        followup_due_at: null,
        notes: '',
        created_at: nowIso,
        updated_at: nowIso,
      };
      this.leads.set(id, lead);
      inserted += 1;
    }

    return { inserted, duplicates_blocked: duplicatesBlocked };
  }

  getLeadById(leadId: number): CRMLead | null {
    return this.leads.get(leadId) || null;
  }

  getLeadEvents(leadId: number): OutreachEvent[] {
    return this.events
      .filter((e) => e.lead_id === leadId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  getLeads(options: { status?: string; search?: string; onlyWhatsapp?: boolean } = {}): CRMLead[] {
    let items = Array.from(this.leads.values());
    if (options.status) {
      items = items.filter((l) => l.status === options.status);
    }
    if (options.onlyWhatsapp) {
      items = items.filter((l) => Boolean(l.whatsapp_url));
    }
    if (options.search && options.search.trim()) {
      const term = options.search.trim().toLowerCase();
      items = items.filter(
        (l) =>
          l.company_name.toLowerCase().includes(term) ||
          l.category.toLowerCase().includes(term) ||
          l.city.toLowerCase().includes(term) ||
          l.campaign_name.toLowerCase().includes(term),
      );
    }
    return items.sort((a, b) => b.opportunity_score - a.opportunity_score || b.id - a.id);
  }

  getNextCopilotLeads(limit = 50): CRMLead[] {
    return Array.from(this.leads.values())
      .filter((l) => l.status === 'pronto')
      .sort((a, b) => {
        const aWa = a.whatsapp_url ? 0 : 1;
        const bWa = b.whatsapp_url ? 0 : 1;
        if (aWa !== bWa) return aWa - bWa;
        if (b.opportunity_score !== a.opportunity_score) return b.opportunity_score - a.opportunity_score;
        return a.id - b.id;
      })
      .slice(0, limit);
  }

  saveLeadMessages(leadId: number, openingMessage: string, followupMessage: string): void {
    const lead = this.leads.get(leadId);
    if (!lead) return;
    lead.opening_message = openingMessage;
    lead.followup_message = followupMessage;
    lead.updated_at = toIsoLocal(new Date());
  }

  markContacted(options: {
    leadId: number;
    messageText: string;
    providerUsed?: string;
    followupHours?: number;
    isFollowup?: boolean;
    maxFollowups?: number;
    now?: Date;
  }): CRMLead | null {
    const {
      leadId,
      messageText,
      providerUsed = 'spintax',
      followupHours = 48,
      isFollowup = false,
      maxFollowups = 2,
      now = new Date(),
    } = options;

    const lead = this.leads.get(leadId);
    if (!lead) return null;

    const nowIso = toIsoLocal(now);
    let nextDueIso: string | null = toIsoLocal(new Date(now.getTime() + followupHours * 3600 * 1000));
    const eventType = isFollowup ? 'followup' : 'first_contact';

    if (isFollowup) {
      const newCount = (lead.followup_count || 0) + 1;
      if (maxFollowups > 0 && newCount >= maxFollowups) {
        nextDueIso = null;
      }
      lead.status = 'contatado';
      lead.followup_message = messageText;
      lead.followup_count = newCount;
      lead.last_contacted_at = nowIso;
      lead.followup_due_at = nextDueIso;
      lead.updated_at = nowIso;
    } else {
      lead.status = 'contatado';
      lead.opening_message = messageText;
      lead.last_contacted_at = nowIso;
      lead.followup_due_at = nextDueIso;
      lead.updated_at = nowIso;
    }

    this.events.push({
      id: this.nextEventId++,
      lead_id: leadId,
      event_type: eventType,
      channel: 'whatsapp',
      message_text: messageText,
      provider_used: providerUsed,
      created_at: nowIso,
    });

    return lead;
  }

  updateLeadStatus(leadId: number, newStatus: string, notes?: string): CRMLead | null {
    if (!CRM_STATUSES.includes(newStatus as CRMStatus)) {
      throw new Error(`Status inválido: ${newStatus}`);
    }
    const lead = this.leads.get(leadId);
    if (!lead) return null;
    lead.status = newStatus as CRMStatus;
    if (notes !== undefined) lead.notes = notes;
    lead.updated_at = toIsoLocal(new Date());
    return lead;
  }

  updateLeadSiteAudit(
    leadId: number,
    audit: {
      raw_website?: string;
      domain?: string | null;
      has_ssl: boolean;
      site_health: string;
      site_details: string;
      digital_status: string;
      commercial_diagnosis: string;
    },
  ): CRMLead | null {
    const lead = this.leads.get(leadId);
    if (!lead) return null;
    if (audit.raw_website) lead.raw_website = audit.raw_website;
    if (audit.domain !== undefined && audit.domain !== null) lead.domain = audit.domain;
    lead.has_ssl = audit.has_ssl ? 1 : 0;
    lead.site_health = audit.site_health;
    lead.site_details = audit.site_details;
    lead.digital_status = audit.digital_status;
    lead.commercial_diagnosis = audit.commercial_diagnosis;
    lead.updated_at = toIsoLocal(new Date());
    return lead;
  }

  getLeadsDueForFollowup(now = new Date()): CRMLead[] {
    const cutoff = toIsoLocal(now);
    return Array.from(this.leads.values())
      .filter((l) => l.status === 'contatado' && l.followup_due_at && l.followup_due_at <= cutoff)
      .sort((a, b) => {
        const cmp = (a.followup_due_at || '').localeCompare(b.followup_due_at || '');
        if (cmp !== 0) return cmp;
        return b.opportunity_score - a.opportunity_score;
      });
  }

  getDailySendStats(now = new Date()): { sent_today: number; last_sent_at: string | null } {
    const dayPrefix = toIsoLocal(now).slice(0, 10);
    const todayEvents = this.events
      .filter((e) => e.created_at.startsWith(dayPrefix))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    return {
      sent_today: todayEvents.length,
      last_sent_at: todayEvents[0]?.created_at || null,
    };
  }

  getNicheMetrics(): NicheMetricRow[] {
    const groups = new Map<
      string,
      {
        category: string;
        city: string;
        extracted: number;
        with_whatsapp: number;
        contacted: number;
        replied: number;
        converted: number;
        scoreSum: number;
      }
    >();

    for (const lead of this.leads.values()) {
      const cat = lead.category.trim() || 'Sem categoria';
      const city = lead.city.trim() || 'Sem cidade';
      const key = `${cat}:::${city}`;
      let g = groups.get(key);
      if (!g) {
        g = {
          category: cat,
          city,
          extracted: 0,
          with_whatsapp: 0,
          contacted: 0,
          replied: 0,
          converted: 0,
          scoreSum: 0,
        };
        groups.set(key, g);
      }
      g.extracted += 1;
      if (lead.whatsapp_url) g.with_whatsapp += 1;
      if (lead.status === 'contatado' || lead.status === 'em_conversa' || lead.status === 'convertido') {
        g.contacted += 1;
      }
      if (lead.status === 'em_conversa' || lead.status === 'convertido') {
        g.replied += 1;
      }
      if (lead.status === 'convertido') {
        g.converted += 1;
      }
      g.scoreSum += lead.opportunity_score;
    }

    const rows: NicheMetricRow[] = [];
    for (const g of groups.values()) {
      const avgScore = Math.round((g.scoreSum / Math.max(1, g.extracted)) * 10) / 10;
      const sendRate = Math.round((g.contacted / Math.max(1, g.extracted)) * 1000) / 10;
      const replyRate = g.contacted > 0 ? Math.round((g.replied / g.contacted) * 1000) / 10 : 0;
      rows.push({
        category: g.category,
        city: g.city,
        extracted: g.extracted,
        with_whatsapp: g.with_whatsapp,
        contacted: g.contacted,
        replied: g.replied,
        converted: g.converted,
        avg_opportunity_score: avgScore,
        send_rate_pct: sendRate,
        reply_rate_pct: replyRate,
      });
    }

    return rows.sort((a, b) => b.extracted - a.extracted || b.avg_opportunity_score - a.avg_opportunity_score);
  }
}

export const sharedCRM = new InMemoryCRMStore();
