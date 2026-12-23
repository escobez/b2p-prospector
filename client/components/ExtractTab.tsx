import { useMemo, useState } from 'react';
import { Check, Copy, Download, ExternalLink, Globe, RotateCcw, Send, SlidersHorizontal, Sparkles } from 'lucide-react';
import {
  formatDigitalStatusLabel,
  normalizeSafeHttpUrl,
  resolveLeadStatusKey,
  resolveLeadWebsite,
  type DigitalStatusFilterKey,
  type LeadRecord,
  type SemanticMatchRow,
  type SiteVerifyTarget,
} from '../types.ts';
import { GlassSpotlight } from './MotionReveal.tsx';

interface ExtractTabProps {
  leads: LeadRecord[];
  totalLeadsCount: number;
  activeFileLabel: string;
  campaignName: string;
  offerPitch: string;
  running: boolean;
  hasActiveFilters: boolean;
  selectedSiteStatuses: DigitalStatusFilterKey[];
  onToggleSiteStatus: (statusKey: DigitalStatusFilterKey) => void;
  onResetFilters: () => void;
  onOpenConfig: () => void;
  onSendToCrm: (filtered: LeadRecord[]) => Promise<void>;
  onInspectSite: (target: SiteVerifyTarget) => void;
}

const CHART_SHADES = ['#818cf8', '#38bdf8', '#34d399', '#fbbf24', '#fb7185', '#9da6be'];

function hasValue(val: unknown): boolean {
  if (val === null || val === undefined) return false;
  const s = String(val).trim();
  return Boolean(s) && s.toLowerCase() !== 'nan';
}

export function ExtractTab({
  leads,
  totalLeadsCount,
  activeFileLabel,
  campaignName,
  offerPitch,
  running,
  hasActiveFilters,
  selectedSiteStatuses,
  onToggleSiteStatus,
  onResetFilters,
  onOpenConfig,
  onSendToCrm,
  onInspectSite,
}: ExtractTabProps) {
  const [sendingCrm, setSendingCrm] = useState(false);
  const [crmNotice, setCrmNotice] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [semanticRanking, setSemanticRanking] = useState(false);
  const [semanticScores, setSemanticScores] = useState<Record<string, number>>({});
  const [semanticErr, setSemanticErr] = useState<string | null>(null);

  const handleSemanticRank = async () => {
    if (leads.length === 0 || semanticRanking) return;
    setSemanticRanking(true);
    setSemanticErr(null);
    try {
      const payloadLeads = leads.slice(0, 60).map((l, idx) => ({
        id: String(l.place_id || `${l.company_name}-${idx}`),
        company_name: l.company_name,
        category: l.category || '',
        city: l.city || '',
        digital_status: l.digital_status || '',
        commercial_diagnosis: l.commercial_diagnosis || '',
        site_details: l.site_details || '',
        opportunity_score: l.opportunity_score ?? l.lead_score ?? 0,
      }));
      const resp = await fetch('/api/ai/semantic-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: offerPitch || 'negócios locais sem site ou com site desatualizado precisando de clientes no WhatsApp',
          leads: payloadLeads,
        }),
      });
      const data = (await resp.json()) as { matches?: SemanticMatchRow[]; error?: string };
      if (!resp.ok || !data.matches) {
        setSemanticErr(data.error || 'Falha ao calcular match semântico.');
        return;
      }
      const map: Record<string, number> = {};
      for (const row of data.matches) {
        map[row.id] = row.similarity_pct;
      }
      setSemanticScores(map);
    } catch {
      setSemanticErr('Erro de rede ao calcular match semântico.');
    } finally {
      setSemanticRanking(false);
    }
  };

  const handleCopyUrl = async (key: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const hasSemanticScores = Object.keys(semanticScores).length > 0;

  const displayedLeads = useMemo(() => {
    const list = leads.map((l, idx) => ({
      lead: l,
      semanticKey: String(l.place_id || `${l.company_name}-${idx}`),
    }));
    if (hasSemanticScores) {
      list.sort((a, b) => (semanticScores[b.semanticKey] ?? -1) - (semanticScores[a.semanticKey] ?? -1));
    }
    return list;
  }, [leads, hasSemanticScores, semanticScores]);

  const kpis = useMemo(() => {
    const total = leads.length;
    const avgScore =
      total > 0
        ? leads.reduce((acc, l) => acc + (l.opportunity_score ?? l.lead_score ?? 0), 0) / total
        : 0;
    const waCount = leads.filter((l) => hasValue(l.whatsapp)).length;
    const painStatuses = new Set([
      'sem_site',
      'apenas_agregador',
      'site_fora_do_ar',
      'site_irrelevante',
      'site_sem_ssl',
      'site_desatualizado',
    ]);
    const noSiteCount = leads.filter((l) => l.digital_status && painStatuses.has(l.digital_status)).length;
    const cnpjCount = leads.filter((l) => hasValue(l.cnpj)).length;
    return { total, avgScore, waCount, noSiteCount, cnpjCount };
  }, [leads]);

  const diagBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const l of leads) {
      const k = resolveLeadStatusKey(l) || l.digital_status || 'desconhecido';
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [leads]);

  const scoreBins = useMemo(() => {
    const bins = Array.from({ length: 10 }, (_, idx) => ({
      label: `${idx * 10}-${idx * 10 + 9}`,
      count: 0,
    }));
    for (const l of leads) {
      const s = Math.max(0, Math.min(100, l.opportunity_score ?? l.lead_score ?? 0));
      const idx = Math.min(9, Math.floor(s / 10));
      bins[idx].count += 1;
    }
    return bins;
  }, [leads]);

  const topCities = useMemo(() => {
    const counts = new Map<string, number>();
    for (const l of leads) {
      const c = (l.city || 'Não informado').trim() || 'Não informado';
      counts.set(c, (counts.get(c) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 7);
  }, [leads]);

  const handleDownload = async (format: 'xlsx' | 'csv') => {
    const resp = await fetch('/api/export/download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        leads: displayedLeads.map((i) => i.lead),
        format,
        filename: format === 'csv' ? 'leads_filtrados.csv' : 'leads_filtrados.xlsx',
      }),
    });
    if (!resp.ok) return;
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = format === 'csv' ? 'leads_filtrados.csv' : 'leads_filtrados.xlsx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (running) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="surface-card h-24 animate-pulse rounded-2xl" />
          ))}
        </div>
        <div className="surface-card space-y-2 rounded-2xl p-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-10 animate-pulse rounded-xl bg-white/[0.05]" />
          ))}
        </div>
      </div>
    );
  }

  if (totalLeadsCount === 0) {
    return (
      <GlassSpotlight className="surface-card-interactive flex flex-col items-start justify-between gap-5 rounded-2xl p-8 sm:flex-row sm:items-center sm:p-10">
        <div className="max-w-xl space-y-2">
          <p className="text-xs font-medium text-indigo-300">Extração &amp; Diagnóstico</p>
          <h3 className="font-display text-xl font-semibold tracking-tight text-white">
            Nenhuma extração carregada ainda
          </h3>
          <p className="text-sm leading-relaxed text-[#9DA6BE]">
            Configure seus nichos, cidades e modo de prospecção para gerar a base auditada com status de site, SSL,
            WhatsApp e score comercial.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenConfig}
          className="liquid-btn-light inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-[#06080F] whitespace-nowrap shrink-0"
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          Configurar Extração
        </button>
      </GlassSpotlight>
    );
  }

  if (leads.length === 0 && hasActiveFilters) {
    return (
      <div className="surface-card flex flex-col items-start justify-between gap-4 rounded-2xl p-8 sm:flex-row sm:items-center">
        <div className="space-y-1.5">
          <h3 className="font-display text-lg font-semibold text-white">
            Nenhum lead corresponde aos filtros ativos
          </h3>
          <p className="text-sm text-[#9DA6BE]">
            Sua base possui <span className="font-mono-tabular text-white">{totalLeadsCount}</span> lead(s), mas a
            combinação atual de status do site e faixa de score comercial não retornou resultados.
          </p>
        </div>
        <button
          type="button"
          onClick={onResetFilters}
          className="liquid-btn-glass inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Limpar filtros globais
        </button>
      </div>
    );
  }

  const maxBin = Math.max(1, ...scoreBins.map((b) => b.count));
  const maxCity = Math.max(1, ...topCities.map((c) => c[1]));

  return (
    <div className="space-y-5">
      {activeFileLabel && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#9DA6BE]">
          <span>Base ativa</span>
          <span aria-hidden="true" className="text-white/20">
            ·
          </span>
          <span className="font-mono-tabular text-[#F5F7FF]">{activeFileLabel}</span>
          {hasActiveFilters && (
            <>
              <span aria-hidden="true" className="text-white/20">
                ·
              </span>
              <span className="text-indigo-300">KPIs e tabela refletem os filtros globais</span>
            </>
          )}
        </div>
      )}

      {/* Liquid Glass KPI Strip */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
        <GlassSpotlight className="surface-card-interactive rounded-2xl p-4">
          <div className="text-xs text-[#9DA6BE]">{hasActiveFilters ? 'Leads Filtrados' : 'Total Extraído'}</div>
          <div className="font-mono-tabular mt-1.5 text-2xl font-semibold text-white">
            {kpis.total}
            {hasActiveFilters && (
              <span className="ml-1.5 text-xs font-normal text-[#6C758F]">/ {totalLeadsCount}</span>
            )}
          </div>
        </GlassSpotlight>
        <GlassSpotlight className="surface-card-interactive rounded-2xl p-4">
          <div className="text-xs text-[#9DA6BE]">Score Médio</div>
          <div className="font-mono-tabular mt-1.5 text-2xl font-semibold text-indigo-300">
            {kpis.avgScore.toFixed(1)}
            <span className="ml-1 text-xs font-normal text-[#6C758F]">/ 100</span>
          </div>
        </GlassSpotlight>
        <GlassSpotlight className="surface-card-interactive rounded-2xl p-4">
          <div className="text-xs text-[#9DA6BE]">Com WhatsApp</div>
          <div className="font-mono-tabular mt-1.5 text-2xl font-semibold text-emerald-400">{kpis.waCount}</div>
        </GlassSpotlight>
        <GlassSpotlight className="surface-card-interactive rounded-2xl p-4">
          <div className="text-xs text-[#9DA6BE]">Com Dor Digital</div>
          <div className="font-mono-tabular mt-1.5 text-2xl font-semibold text-amber-400">{kpis.noSiteCount}</div>
        </GlassSpotlight>
        <GlassSpotlight className="surface-card-interactive rounded-2xl p-4">
          <div className="text-xs text-[#9DA6BE]">Com CNPJ / QSA</div>
          <div className="font-mono-tabular mt-1.5 text-2xl font-semibold text-white">{kpis.cnpjCount}</div>
        </GlassSpotlight>
      </div>

      {/* 3 Analytical Breakdown Glass Panels */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="surface-card rounded-2xl p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">Diagnóstico Digital</h3>
            <span className="text-[11px] text-[#6C758F]">clique para filtrar</span>
          </div>
          <div className="space-y-2.5">
            {diagBreakdown.map(([status, count], idx) => {
              const pct = Math.round((count / Math.max(1, leads.length)) * 100);
              const isFilterable =
                status === 'sem_site' ||
                status === 'site_sem_ssl' ||
                status === 'site_fora_do_ar' ||
                status === 'site_desatualizado' ||
                status === 'site_irrelevante' ||
                status === 'apenas_agregador' ||
                status === 'site_ok';
              const isSelected = isFilterable && selectedSiteStatuses.includes(status);

              return (
                <button
                  key={status}
                  type="button"
                  disabled={!isFilterable}
                  onClick={() => isFilterable && onToggleSiteStatus(status)}
                  className={`block w-full space-y-1.5 rounded-xl p-1.5 text-left transition ${
                    isSelected ? 'bg-indigo-500/18' : 'hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className={`truncate ${isSelected ? 'font-medium text-white' : 'text-[#9DA6BE]'}`}>
                      {formatDigitalStatusLabel(status)}
                    </span>
                    <span className="font-mono-tabular text-[#F5F7FF]">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full rounded-full transition-all duration-500 ease-out"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: CHART_SHADES[idx % CHART_SHADES.length],
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="surface-card rounded-2xl p-5">
          <h3 className="mb-4 text-sm font-semibold text-white">Distribuição de Score</h3>
          <div className="flex h-44 items-end gap-1.5 pt-4">
            {scoreBins.map((bin) => (
              <div key={bin.label} className="flex flex-1 flex-col items-center gap-1.5">
                <span className="font-mono-tabular text-[10px] text-[#9DA6BE]">{bin.count || ''}</span>
                <div className="flex h-28 w-full items-end rounded-md bg-white/[0.05]">
                  <div
                    className="w-full rounded-t-md bg-gradient-to-t from-indigo-500 via-indigo-400 to-sky-300 transition-all duration-500 ease-out"
                    style={{ height: `${Math.round((bin.count / maxBin) * 100)}%` }}
                  />
                </div>
                <span className="font-mono-tabular text-[10px] text-[#6C758F]">{bin.label.split('-')[0]}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="surface-card rounded-2xl p-5">
          <h3 className="mb-4 text-sm font-semibold text-white">Top Cidades</h3>
          <div className="space-y-3">
            {topCities.map(([city, count]) => (
              <div key={city} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="truncate text-[#9DA6BE]">{city}</span>
                  <span className="font-mono-tabular text-[#F5F7FF]">{count}</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-sky-400 transition-all duration-500 ease-out"
                    style={{ width: `${Math.round((count / maxCity) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* High-Density Liquid Glass Lead Table */}
      <div className="surface-card space-y-4 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-white">Leads Extraídos e Diagnóstico</h3>
            <p className="mt-0.5 text-xs text-[#9DA6BE]">
              Clique em qualquer URL para abrir ou use Testar para auditar DNS, SSL e atualização ao vivo.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={semanticRanking || leads.length === 0}
              onClick={() => void handleSemanticRank()}
              className="liquid-btn-glass inline-flex items-center gap-1.5 rounded-xl border-indigo-400/35 px-3 py-1.5 text-xs font-medium text-indigo-200 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-indigo-300" aria-hidden="true" />
              {semanticRanking ? 'Calculando Match...' : 'Ordenar por Match ICP (IA)'}
            </button>
            <span className="font-mono-tabular text-xs text-[#9DA6BE]">
              Exibindo {displayedLeads.length} de {totalLeadsCount}
            </span>
          </div>
        </div>

        {semanticErr && (
          <div className="rounded-xl border border-rose-400/35 bg-rose-950/35 px-3.5 py-2 text-xs text-rose-200">
            {semanticErr}
          </div>
        )}

        <div className="max-h-[480px] overflow-auto rounded-xl border border-white/[0.09]">
          <table className="min-w-full divide-y divide-white/[0.08] text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[#0B0F1A]/90 text-[#9DA6BE] backdrop-blur-md">
              <tr>
                <th className="px-3.5 py-3 font-medium">Score</th>
                <th className="px-3.5 py-3 font-medium">Empresa</th>
                <th className="px-3.5 py-3 font-medium">Diagnóstico</th>
                <th className="px-3.5 py-3 font-medium">Cidade / UF</th>
                <th className="px-3.5 py-3 font-medium">Telefone</th>
                <th className="px-3.5 py-3 font-medium">WhatsApp</th>
                <th className="px-3.5 py-3 font-medium">Site / URL (Clicável)</th>
                <th className="px-3.5 py-3 font-medium">E-mail</th>
                <th className="px-3.5 py-3 font-medium">CNPJ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] bg-[#0B0F1A]/40">
              {displayedLeads.map(({ lead, semanticKey }, idx) => {
                const score = lead.opportunity_score ?? lead.lead_score ?? 0;
                const rowKey = `${lead.place_id || lead.company_name}-${idx}`;
                const site = resolveLeadWebsite(lead);
                const matchPct = semanticScores[semanticKey];

                return (
                  <tr key={rowKey} className="transition-colors duration-150 hover:bg-white/[0.05]">
                    <td className="px-3.5 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular w-7 font-semibold text-white">{score}</span>
                        <div className="h-1.5 w-14 overflow-hidden rounded-full bg-white/[0.09]">
                          <div
                            className={`h-full ${
                              score >= 70
                                ? 'bg-gradient-to-r from-indigo-400 to-sky-300'
                                : score >= 40
                                  ? 'bg-amber-400'
                                  : 'bg-[#6C758F]'
                            }`}
                            style={{ width: `${Math.min(100, score)}%` }}
                          />
                        </div>
                      </div>
                      {matchPct !== undefined && (
                        <div className="font-mono-tabular mt-1 text-[10px] text-indigo-300">ICP {matchPct}%</div>
                      )}
                    </td>
                    <td className="px-3.5 py-3">
                      <div className="font-medium text-[#F5F7FF]">{lead.company_name}</div>
                      {lead.category && <div className="text-[11px] text-[#9DA6BE]">{lead.category}</div>}
                    </td>
                    <td className="px-3.5 py-3">
                      <div
                        className={
                          lead.digital_status === 'site_ok'
                            ? 'text-emerald-400'
                            : lead.digital_status === 'site_fora_do_ar'
                              ? 'text-rose-400'
                              : lead.digital_status === 'sem_site'
                                ? 'text-sky-300'
                                : 'text-amber-300'
                        }
                      >
                        {formatDigitalStatusLabel(lead.digital_status)}
                      </div>
                      {lead.site_details && (
                        <div className="max-w-[200px] truncate text-[11px] text-[#6C758F]" title={lead.site_details}>
                          {lead.site_details}
                        </div>
                      )}
                    </td>
                    <td className="px-3.5 py-3 text-[#9DA6BE]">
                      {[lead.city, lead.state].filter(Boolean).join(' / ') || '-'}
                    </td>
                    <td className="px-3.5 py-3">
                      <div className="font-mono-tabular text-[#F5F7FF]">{lead.phone || '-'}</div>
                      {lead.phone_type && <div className="text-[11px] text-[#6C758F]">{lead.phone_type}</div>}
                    </td>
                    <td className="px-3.5 py-3">
                      {(() => {
                        const safeWaHref = normalizeSafeHttpUrl(lead.whatsapp, true);
                        return safeWaHref ? (
                          <a
                            href={safeWaHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-emerald-400 hover:text-emerald-300"
                          >
                            Abrir
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        ) : (
                          <span className="text-[#6C758F]">-</span>
                        );
                      })()}
                    </td>
                    <td className="px-3.5 py-3">
                      {site.url ? (
                        <div className="space-y-1">
                          <a
                            href={site.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={site.url}
                            className="font-mono-tabular inline-flex max-w-[220px] items-center gap-1 text-indigo-300 underline decoration-indigo-400/35 underline-offset-2 transition hover:text-indigo-200"
                          >
                            <span className="truncate">{site.displayUrl}</span>
                            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                          </a>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`text-[10px] ${
                                site.kind === 'social'
                                  ? 'text-indigo-300'
                                  : lead.has_ssl
                                    ? 'text-emerald-400'
                                    : 'text-amber-300'
                              }`}
                            >
                              {site.kind === 'social'
                                ? 'Rede/Agregador'
                                : lead.has_ssl
                                  ? 'HTTPS'
                                  : 'Sem SSL / HTTP'}
                            </span>
                            <span aria-hidden="true" className="text-white/20">
                              ·
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                onInspectSite({
                                  url: site.url!,
                                  companyName: lead.company_name,
                                  digitalStatus: lead.digital_status,
                                })
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#F5F7FF]/85 transition hover:text-indigo-300"
                            >
                              <Globe className="h-3 w-3" aria-hidden="true" />
                              Testar
                            </button>
                            <span aria-hidden="true" className="text-white/20">
                              ·
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopyUrl(rowKey, site.url!)}
                              title="Copiar URL"
                              className="inline-flex items-center gap-0.5 text-[11px] text-[#9DA6BE] transition hover:text-white"
                            >
                              {copiedKey === rowKey ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                                  <span className="text-emerald-400">Copiado</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" aria-hidden="true" />
                                  Copiar
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="text-[#6C758F]">Sem site</span>
                          <button
                            type="button"
                            onClick={() =>
                              onInspectSite({
                                url: '',
                                companyName: lead.company_name,
                                digitalStatus: lead.digital_status,
                              })
                            }
                            className="text-[11px] text-indigo-300 hover:text-indigo-200"
                          >
                            Testar URL
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="px-3.5 py-3 text-[#9DA6BE]">{lead.email || '-'}</td>
                    <td className="font-mono-tabular px-3.5 py-3 text-[#9DA6BE]">{lead.cnpj || '-'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleDownload('xlsx')}
              className="liquid-btn-glass inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium text-[#F5F7FF] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-[#9DA6BE]" aria-hidden="true" />
              Baixar Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => handleDownload('csv')}
              className="liquid-btn-glass inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium text-[#F5F7FF] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-[#9DA6BE]" aria-hidden="true" />
              Baixar CSV (.csv)
            </button>
          </div>

          <button
            type="button"
            disabled={sendingCrm || displayedLeads.length === 0}
            onClick={async () => {
              setSendingCrm(true);
              setCrmNotice(null);
              try {
                const payload = displayedLeads.map((i) => i.lead);
                await onSendToCrm(payload);
                setCrmNotice(`${payload.length} lead(s) enviados para o Mini-CRM (${campaignName}).`);
              } finally {
                setSendingCrm(false);
              }
            }}
            className="liquid-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 whitespace-nowrap"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {sendingCrm ? 'Enviando...' : 'Enviar Filtrados ao Mini-CRM'}
          </button>
        </div>

        {crmNotice && (
          <div className="animate-panel-in rounded-xl border border-emerald-400/35 bg-emerald-950/35 px-4 py-2.5 text-xs text-emerald-200 backdrop-blur-md">
            {crmNotice}
          </div>
        )}
      </div>
    </div>
  );
}
