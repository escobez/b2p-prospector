import type { LeadRecord } from './types.ts';

export const DIGITAL_STATUS_LABELS: Record<string, string> = {
  sem_site: 'Sem website cadastrado — alta oportunidade para criar presença digital profissional.',
  apenas_agregador: 'Usa apenas rede social ou agregador (Instagram/Linktree) como site principal.',
  site_fora_do_ar: 'Domínio cadastrado está fora do ar ou inacessível no momento.',
  site_irrelevante: 'Domínio ativo, mas exibe página em construção, estacionada ou sem conteúdo real.',
  site_sem_ssl: 'Website ativo sem certificado HTTPS/SSL (exibe alerta de site não seguro).',
  site_desatualizado: 'Website ativo, mas com sinais claros de desatualização técnica ou visual.',
  site_ok: 'Website ativo com HTTPS/SSL.',
};

function hasText(val: unknown): boolean {
  if (val === null || val === undefined) return false;
  const s = String(val).trim();
  return Boolean(s) && s.toLowerCase() !== 'nan';
}

export function classifyDigitalPresence(row: LeadRecord): [string, string] {
  const rawType = String(row.raw_website_type || '').trim().toLowerCase();
  const siteHealth = String(row.site_health || '').trim().toLowerCase();
  const hasDomain = hasText(row.domain);
  const siteIsAlive = Boolean(row.site_is_alive);
  const hasSsl = Boolean(row.has_ssl);

  let status: string;
  if (
    siteHealth === 'redirected_social' ||
    rawType === 'aggregator_only' ||
    (!hasDomain && hasText(row.social_url))
  ) {
    status = 'apenas_agregador';
  } else if (!hasDomain) {
    status = 'sem_site';
  } else if (!siteIsAlive) {
    status = 'site_fora_do_ar';
  } else if (siteHealth === 'irrelevant_content') {
    status = 'site_irrelevante';
  } else if (!hasSsl) {
    status = 'site_sem_ssl';
  } else {
    status = 'site_ok';
  }

  return [status, DIGITAL_STATUS_LABELS[status] || DIGITAL_STATUS_LABELS.site_ok];
}

export function computeOpportunityScore(row: LeadRecord): number {
  let score = 0;

  const phoneType = String(row.phone_type || '').trim().toLowerCase();
  if (phoneType === 'whatsapp_confirmed') score += 35;
  else if (phoneType === 'mobile_whatsapp_likely' || Boolean(row.is_whatsapp_likely)) score += 30;
  else if (phoneType === 'landline' || hasText(row.phone)) score += 10;

  const emailStatus = String(row.email_status || '').trim().toLowerCase();
  if (['ok', 'mx_valid', 'catch_all'].includes(emailStatus) || hasText(row.email)) {
    score += 10;
  }

  const digitalStatus = String(row.digital_status || '').trim().toLowerCase();
  if (digitalStatus === 'sem_site' || digitalStatus === 'site_fora_do_ar') score += 35;
  else if (digitalStatus === 'site_irrelevante') score += 32;
  else if (digitalStatus === 'apenas_agregador') score += 30;
  else if (digitalStatus === 'site_sem_ssl') score += 25;
  else if (digitalStatus === 'site_desatualizado') score += 22;
  else if (digitalStatus === 'site_ok') score += 10;

  const reviews = typeof row.reviews === 'number' ? row.reviews : Number(row.reviews);
  const rating = typeof row.rating === 'number' ? row.rating : Number(row.rating);
  const hasGoodReputation =
    (Number.isFinite(reviews) && reviews >= 5) || (Number.isFinite(rating) && rating >= 4.0);
  if (hasGoodReputation) score += 10;

  if (hasText(row.cnpj) || hasText(row.razao_social)) score += 5;
  if (hasText(row.social_url) || hasText(row.facebook_url)) score += 5;

  return Math.min(score, 100);
}

export function applyCommercialDiagnostics(leads: LeadRecord[]): LeadRecord[] {
  return leads.map((row) => {
    const [digital_status, commercial_diagnosis] = classifyDigitalPresence(row);
    const updated: LeadRecord = {
      ...row,
      digital_status,
      commercial_diagnosis,
    };
    updated.opportunity_score = computeOpportunityScore(updated);
    return updated;
  });
}
