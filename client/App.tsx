import { useCallback, useEffect, useMemo, useState } from 'react';
import { Globe, Menu, SlidersHorizontal, X } from 'lucide-react';
import { AiHubTab } from './components/AiHubTab.tsx';
import { ConfigDrawer } from './components/ConfigDrawer.tsx';
import { CopilotTab } from './components/CopilotTab.tsx';
import { ExtractTab } from './components/ExtractTab.tsx';
import { FollowupTab } from './components/FollowupTab.tsx';
import { KanbanTab } from './components/KanbanTab.tsx';
import { LandingOverview, type WorkspaceTabTarget } from './components/LandingOverview.tsx';
import { MetricsTab } from './components/MetricsTab.tsx';
import { SiteVerifierModal } from './components/SiteVerifierModal.tsx';
import { WorkspaceFilterBar } from './components/WorkspaceFilterBar.tsx';
import {
  countActiveWorkspaceFilters,
  DEFAULT_WORKSPACE_FILTERS,
  hasLeadWhatsapp,
  matchesWorkspaceFilters,
  type BootstrapData,
  type CRMLead,
  type DigitalStatusFilterKey,
  type LeadRecord,
  type NicheMetricRow,
  type SafeModeStatus,
  type SavedExportMeta,
  type SiteAuditResult,
  type SiteVerifyTarget,
  type WorkspaceFilters,
} from './types.ts';

type ActiveTab = WorkspaceTabTarget;
type ViewMode = 'overview' | 'workspace';

const DEFAULT_SAFE_STATUS: SafeModeStatus = {
  can_send: true,
  sent_today: 0,
  daily_limit: 10,
  remaining_today: 10,
  in_business_hours: true,
  cooldown_remaining_sec: 0,
  recommended_next_delay_sec: 60,
  warnings: [],
};

function computeFilteredMetrics(leads: CRMLead[]): NicheMetricRow[] {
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

  for (const lead of leads) {
    const category = (lead.category || 'Sem categoria').trim() || 'Sem categoria';
    const city = (lead.city || 'Não informada').trim() || 'Não informada';
    const key = `${category}|||${city}`;
    const existing = groups.get(key) || {
      category,
      city,
      extracted: 0,
      with_whatsapp: 0,
      contacted: 0,
      replied: 0,
      converted: 0,
      scoreSum: 0,
    };
    existing.extracted += 1;
    if (hasLeadWhatsapp(lead)) existing.with_whatsapp += 1;
    if (lead.status === 'contatado' || lead.status === 'em_conversa' || lead.status === 'convertido') {
      existing.contacted += 1;
    }
    if (lead.status === 'em_conversa' || lead.status === 'convertido') {
      existing.replied += 1;
    }
    if (lead.status === 'convertido') {
      existing.converted += 1;
    }
    existing.scoreSum += lead.opportunity_score ?? lead.lead_score ?? 0;
    groups.set(key, existing);
  }

  return Array.from(groups.values())
    .map((g) => ({
      category: g.category,
      city: g.city,
      extracted: g.extracted,
      with_whatsapp: g.with_whatsapp,
      contacted: g.contacted,
      replied: g.replied,
      converted: g.converted,
      avg_opportunity_score: Number((g.scoreSum / Math.max(1, g.extracted)).toFixed(1)),
      send_rate_pct: Number(((g.contacted / Math.max(1, g.extracted)) * 100).toFixed(1)),
      reply_rate_pct: Number(((g.replied / Math.max(1, g.contacted)) * 100).toFixed(1)),
    }))
    .sort((a, b) => b.extracted - a.extracted);
}

export default function App() {
  const [bootstrap, setBootstrap] = useState<BootstrapData | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('overview');
  const [activeTab, setActiveTab] = useState<ActiveTab>('extract');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [configDrawerOpen, setConfigDrawerOpen] = useState(false);
  const [verifierOpen, setVerifierOpen] = useState(false);
  const [verifierTarget, setVerifierTarget] = useState<SiteVerifyTarget | null>(null);

  // Global Workspace Filters
  const [workspaceFilters, setWorkspaceFilters] = useState<WorkspaceFilters>(DEFAULT_WORKSPACE_FILTERS);

  // Pipeline configuration
  const [prospectingMode, setProspectingMode] = useState<'local' | 'corporate'>('local');
  const [campaignName, setCampaignName] = useState('campanha_local');
  const [queriesText, setQueriesText] = useState('');
  const [source, setSource] = useState<'auto' | 'overpass' | 'outscraper'>('auto');
  const [limitPerQuery, setLimitPerQuery] = useState(20);
  const [outputFilename, setOutputFilename] = useState('leads_b2b_qualificados.xlsx');
  const [autoSaveCrm, setAutoSaveCrm] = useState(true);

  const [checkLiveSites, setCheckLiveSites] = useState(true);
  const [scrapeSiteContacts, setScrapeSiteContacts] = useState(true);
  const [enableCnpjEnrichment, setEnableCnpjEnrichment] = useState(true);
  const [allowCatchAll, setAllowCatchAll] = useState(false);
  const [useCache, setUseCache] = useState(true);
  const [cacheTtlDays, setCacheTtlDays] = useState(30);

  // Safe Mode configuration
  const [warmupLevel, setWarmupLevel] = useState('iniciante_10');
  const [followupHours, setFollowupHours] = useState(48);
  const [bhStart, setBhStart] = useState(8);
  const [bhEnd, setBhEnd] = useState(18);
  const [allowSat, setAllowSat] = useState(true);
  const [allowSun, setAllowSun] = useState(false);
  const [minDelaySec, setMinDelaySec] = useState(45);

  // Workspace data
  const [leads, setLeads] = useState<LeadRecord[]>([]);
  const [activeFileLabel, setActiveFileLabel] = useState('');
  const [savedExports, setSavedExports] = useState<SavedExportMeta[]>([]);
  const [selectedExport, setSelectedExport] = useState('');

  const [crmLeads, setCrmLeads] = useState<CRMLead[]>([]);
  const [copilotQueue, setCopilotQueue] = useState<CRMLead[]>([]);
  const [dueFollowups, setDueFollowups] = useState<CRMLead[]>([]);
  const [nicheMetrics, setNicheMetrics] = useState<NicheMetricRow[]>([]);
  const [safeStatus, setSafeStatus] = useState<SafeModeStatus>(DEFAULT_SAFE_STATUS);
  const [offerPitch, setOfferPitch] = useState('');
  const [allowLandlineWa, setAllowLandlineWa] = useState(false);

  // Execution feedback
  const [running, setRunning] = useState(false);
  const [runStatusMsg, setRunStatusMsg] = useState<string | null>(null);
  const [runErrorMsg, setRunErrorMsg] = useState<string | null>(null);
  const [sidebarNotice, setSidebarNotice] = useState<string | null>(null);

  const refreshCrmAndStats = useCallback(async () => {
    const [crmRes, queueRes, dueRes, metricsRes, exportsRes, safeRes] = await Promise.all([
      fetch('/api/crm/leads').then((r) => r.json()),
      fetch('/api/copilot/queue').then((r) => r.json()),
      fetch('/api/followups/due').then((r) => r.json()),
      fetch('/api/metrics/niche').then((r) => r.json()),
      fetch('/api/exports').then((r) => r.json()),
      fetch('/api/copilot/safe-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          warmup_level: warmupLevel,
          business_hours_start: bhStart,
          business_hours_end: bhEnd,
          allow_saturday: allowSat,
          allow_sunday: allowSun,
          min_delay_seconds: minDelaySec,
          max_delay_seconds: Math.max(minDelaySec + 45, 120),
        }),
      }).then((r) => r.json()),
    ]);

    setCrmLeads(crmRes.leads || []);
    setCopilotQueue(queueRes.leads || []);
    setDueFollowups(dueRes.leads || []);
    setNicheMetrics(metricsRes.metrics || []);
    const expList: SavedExportMeta[] = exportsRes.exports || [];
    setSavedExports(expList);
    if (expList.length > 0) {
      setSelectedExport((prev) => prev || expList[0].filename);
    }
    setSafeStatus(safeRes);
  }, [warmupLevel, bhStart, bhEnd, allowSat, allowSun, minDelaySec]);

  useEffect(() => {
    fetch('/api/bootstrap')
      .then((r) => r.json())
      .then((data: BootstrapData) => {
        setBootstrap(data);
        setQueriesText(data.defaultQueries);
        setOfferPitch(data.defaultOfferPitch);
        setSavedExports(data.savedExports || []);
        if (data.savedExports?.length) {
          setSelectedExport(data.savedExports[0].filename);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshCrmAndStats().catch(() => {});
  }, [refreshCrmAndStats]);

  // Global filtered datasets synchronized across all Workspace tabs
  const hasActiveFilters = useMemo(() => countActiveWorkspaceFilters(workspaceFilters) > 0, [workspaceFilters]);

  const filteredExtractedLeads = useMemo(
    () => leads.filter((l) => matchesWorkspaceFilters(l, workspaceFilters)),
    [leads, workspaceFilters],
  );

  const filteredCopilotQueue = useMemo(
    () => copilotQueue.filter((l) => matchesWorkspaceFilters(l, workspaceFilters)),
    [copilotQueue, workspaceFilters],
  );

  const filteredCrmLeads = useMemo(
    () => crmLeads.filter((l) => matchesWorkspaceFilters(l, workspaceFilters)),
    [crmLeads, workspaceFilters],
  );

  const filteredDueFollowups = useMemo(
    () => dueFollowups.filter((l) => matchesWorkspaceFilters(l, workspaceFilters)),
    [dueFollowups, workspaceFilters],
  );

  const effectiveMetrics = useMemo(() => {
    if (!hasActiveFilters) return nicheMetrics;
    return computeFilteredMetrics(filteredCrmLeads);
  }, [hasActiveFilters, nicheMetrics, filteredCrmLeads]);

  const activeFilterScope = useMemo(() => {
    switch (activeTab) {
      case 'extract':
        return {
          dataset: leads,
          filteredCount: filteredExtractedLeads.length,
          label: 'Extração',
        };
      case 'copilot':
        return {
          dataset: copilotQueue,
          filteredCount: filteredCopilotQueue.length,
          label: 'Copiloto',
        };
      case 'kanban':
        return {
          dataset: crmLeads,
          filteredCount: filteredCrmLeads.length,
          label: 'Mini-CRM',
        };
      case 'followup':
        return {
          dataset: dueFollowups,
          filteredCount: filteredDueFollowups.length,
          label: 'Retomada',
        };
      case 'metrics':
        return {
          dataset: crmLeads,
          filteredCount: filteredCrmLeads.length,
          label: 'Métricas CRM',
        };
      case 'ai':
        return leads.length > 0
          ? {
              dataset: leads,
              filteredCount: filteredExtractedLeads.length,
              label: 'Central IA',
            }
          : {
              dataset: crmLeads,
              filteredCount: filteredCrmLeads.length,
              label: 'Central IA',
            };
    }
  }, [
    activeTab,
    leads,
    filteredExtractedLeads.length,
    copilotQueue,
    filteredCopilotQueue.length,
    crmLeads,
    filteredCrmLeads.length,
    dueFollowups,
    filteredDueFollowups.length,
  ]);

  const handleResetFilters = useCallback(() => {
    setWorkspaceFilters({ ...DEFAULT_WORKSPACE_FILTERS });
  }, []);

  const handleToggleSiteStatusFilter = useCallback((statusKey: DigitalStatusFilterKey) => {
    setWorkspaceFilters((prev) => {
      const exists = prev.siteStatuses.includes(statusKey);
      return {
        ...prev,
        siteStatuses: exists
          ? prev.siteStatuses.filter((s) => s !== statusKey)
          : [...prev.siteStatuses, statusKey],
      };
    });
  }, []);

  const handleOpenWorkspace = (tab: ActiveTab = 'extract', openConfigDrawer = false) => {
    setViewMode('workspace');
    setActiveTab(tab);
    setConfigDrawerOpen(openConfigDrawer);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleInspectSite = useCallback((target: SiteVerifyTarget) => {
    setVerifierTarget(target);
    setVerifierOpen(true);
  }, []);

  const handleAuditCompleted = useCallback((audit: SiteAuditResult, target: SiteVerifyTarget | null) => {
    if (!target?.companyName) return;
    setLeads((prev) =>
      prev.map((lead) => {
        if (lead.company_name !== target.companyName) return lead;
        return {
          ...lead,
          raw_website: audit.final_url || audit.checked_url || lead.raw_website,
          domain: audit.domain ?? lead.domain,
          has_ssl: audit.https_supported,
          site_is_alive: audit.is_reachable,
          site_health: audit.site_health,
          site_details: audit.site_details,
          digital_status: audit.digital_status,
          commercial_diagnosis: audit.summary,
        };
      }),
    );
  }, []);

  const handleRunPipeline = async () => {
    const parsedQueries = queriesText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));

    if (parsedQueries.length === 0) {
      setRunErrorMsg('Informe pelo menos uma busca na gaveta de configuração.');
      return;
    }

    setViewMode('workspace');
    setActiveTab('extract');
    setConfigDrawerOpen(false);
    setRunning(true);
    setRunErrorMsg(null);
    setRunStatusMsg(
      `Executando pipeline B2B (${parsedQueries.length} consulta(s) · modo ${prospectingMode} · fonte ${source})...`,
    );

    try {
      const resp = await fetch('/api/pipeline/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          queries: parsedQueries,
          limitPerQuery,
          outputFilename: outputFilename.trim() || 'leads_b2b_qualificados.xlsx',
          source,
          skipLiveSiteCheck: !checkLiveSites,
          useCache,
          allowCatchAll,
          cacheTtlDays,
          scrapeSiteContacts,
          enableCnpjEnrichment,
          mode: prospectingMode,
          saveToCrm: autoSaveCrm,
          campaignName,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setRunErrorMsg(`Falha ao executar pipeline: ${data.error || 'Erro desconhecido'}`);
        setRunStatusMsg(null);
        return;
      }

      const resultLeads: LeadRecord[] = data.leads || [];
      setLeads(resultLeads);
      setActiveFileLabel(data.outputFilename || outputFilename);
      setSelectedExport(data.outputFilename || outputFilename);

      const crmMsg = data.crmStats
        ? ` · Mini-CRM: +${data.crmStats.inserted} novos, ${data.crmStats.duplicates_blocked} duplicados bloqueados.`
        : '';
      setRunStatusMsg(`Concluído: ${resultLeads.length} lead(s) processado(s)${crmMsg}`);
      await refreshCrmAndStats();
    } catch (err) {
      setRunErrorMsg(`Falha ao executar pipeline: ${err instanceof Error ? err.message : 'Erro de rede'}`);
      setRunStatusMsg(null);
    } finally {
      setRunning(false);
    }
  };

  const handleSendToCrm = async (filtered: LeadRecord[]) => {
    const resp = await fetch('/api/crm/upsert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ leads: filtered, campaignName }),
    });
    if (resp.ok) {
      const stats = await resp.json();
      setRunStatusMsg(
        `Enviado ao Mini-CRM: +${stats.inserted ?? filtered.length} novos (${stats.duplicates_blocked ?? 0} duplicados bloqueados).`,
      );
    }
    await refreshCrmAndStats();
  };

  const handleLoadSavedExport = async (toCrm: boolean, filenameOverride?: string) => {
    const targetFile = filenameOverride || selectedExport;
    if (!targetFile) return;
    if (filenameOverride) {
      setSelectedExport(filenameOverride);
    }
    const resp = await fetch(`/api/exports/${encodeURIComponent(targetFile)}`);
    if (!resp.ok) return;
    const data = (await resp.json()) as { filename: string; leads: LeadRecord[] };
    if (toCrm) {
      const up = await fetch('/api/crm/upsert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leads: data.leads, campaignName: targetFile.replace(/\.[^.]+$/, '') }),
      }).then((r) => r.json());
      setSidebarNotice(`CRM atualizado: +${up.inserted} novos (${up.duplicates_blocked} duplicados bloqueados).`);
      await refreshCrmAndStats();
    } else {
      setLeads(data.leads || []);
      setActiveFileLabel(data.filename);
      setSidebarNotice(`Carregado no Workspace: ${data.filename}`);
      setViewMode('workspace');
      setActiveTab('extract');
      setConfigDrawerOpen(false);
    }
  };

  const workspaceTabs: ReadonlyArray<{ key: ActiveTab; label: string; count?: string }> = [
    {
      key: 'extract',
      label: 'Extração',
      count: leads.length > 0 ? `${filteredExtractedLeads.length}` : undefined,
    },
    {
      key: 'copilot',
      label: 'Copiloto',
      count: `${filteredCopilotQueue.length}`,
    },
    {
      key: 'kanban',
      label: 'Mini-CRM',
      count: `${filteredCrmLeads.length}`,
    },
    {
      key: 'followup',
      label: 'Retomar Hoje',
      count: `${filteredDueFollowups.length}`,
    },
    {
      key: 'metrics',
      label: 'Métricas',
    },
    {
      key: 'ai',
      label: 'Central IA',
    },
  ];

  return (
    <div className="relative isolate min-h-screen bg-[#06080F] text-[#F5F7FF]">
      {/* Fixed Liquid Glass Ambient Light Refraction Layer */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="animate-liquid-orb-a absolute -left-32 -top-40 h-[540px] w-[540px] rounded-full bg-[radial-gradient(circle,rgba(99,102,241,0.22)_0%,rgba(79,70,229,0.06)_45%,transparent_72%)] blur-3xl" />
        <div className="animate-liquid-orb-b absolute -right-24 top-[14%] h-[500px] w-[500px] rounded-full bg-[radial-gradient(circle,rgba(56,189,248,0.16)_0%,rgba(99,102,241,0.06)_45%,transparent_72%)] blur-3xl" />
        <div className="animate-liquid-orb-c absolute -bottom-48 left-[28%] h-[520px] w-[620px] rounded-full bg-[radial-gradient(circle,rgba(139,92,246,0.17)_0%,rgba(59,130,246,0.05)_48%,transparent_74%)] blur-3xl" />
      </div>

      {/* Foreground App Shell (no z-index stacking trap so blend modes composite directly with canvas) */}
      <div className="relative flex min-h-screen flex-col">
        {/* 3-Zone Liquid Glass Top Navigation Bar */}
        <header className="liquid-glass-bar sticky top-0 z-40 border-b border-white/[0.09]">
          <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-5 sm:px-6 lg:px-10">
            {/* Zone 1: Brand Wordmark */}
            <button
              type="button"
              onClick={() => {
                setViewMode('overview');
                setMobileMenuOpen(false);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="group inline-flex items-center gap-2.5 font-display text-[15px] font-semibold tracking-tight text-white transition-colors hover:text-indigo-200 whitespace-nowrap shrink-0"
            >
              <svg
                className="h-5 w-5 text-indigo-300 transition-transform duration-300 group-hover:scale-110"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M12 2.5L20.5 7.25V16.75L12 21.5L3.5 16.75V7.25L12 2.5Z"
                  stroke="currentColor"
                  strokeWidth="1.7"
                />
                <path
                  d="M7.5 9.5L12 15.5L16.5 9.5"
                  stroke="#F5F7FF"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>Vértice B2B</span>
            </button>

            {/* Zone 2: Navigation Links (Desktop) */}
            <nav
              aria-label="Navegação principal"
              className="hidden items-center gap-6 text-[13px] text-[#9DA6BE] md:flex"
            >
              {viewMode === 'overview' ? (
                <>
                  <a href="#capacidades" className="transition-colors hover:text-white whitespace-nowrap shrink-0">
                    Capacidades
                  </a>
                  <a href="#diagnostico" className="transition-colors hover:text-white whitespace-nowrap shrink-0">
                    Diagnóstico
                  </a>
                  <a href="#copiloto" className="transition-colors hover:text-white whitespace-nowrap shrink-0">
                    Copiloto
                  </a>
                  <a href="#pipeline" className="transition-colors hover:text-white whitespace-nowrap shrink-0">
                    Mini-CRM
                  </a>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setViewMode('overview')}
                    className="transition-colors hover:text-white whitespace-nowrap shrink-0"
                  >
                    Visão Geral
                  </button>
                  {workspaceTabs.map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setActiveTab(t.key)}
                      className={`transition-colors whitespace-nowrap shrink-0 ${
                        activeTab === t.key ? 'font-medium text-white' : 'hover:text-white'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </>
              )}
            </nav>

            {/* Zone 3: Single Primary Action + Mobile Menu Trigger */}
            <div className="flex items-center gap-2 shrink-0">
              {viewMode === 'overview' ? (
                <button
                  type="button"
                  onClick={() => handleOpenWorkspace('extract', false)}
                  className="liquid-btn-light rounded-xl px-4 py-2 text-xs font-semibold text-[#06080F] sm:text-[13px] whitespace-nowrap shrink-0"
                >
                  Abrir Workspace
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfigDrawerOpen(true)}
                  className="liquid-btn-primary inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-white sm:px-4 sm:text-[13px] whitespace-nowrap shrink-0"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Configurar Operação</span>
                  <span className="sm:hidden">Configurar</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label={mobileMenuOpen ? 'Fechar menu' : 'Abrir menu'}
                aria-expanded={mobileMenuOpen}
                className="liquid-btn-glass inline-flex h-9 w-9 items-center justify-center rounded-xl text-[#C4CCE2] hover:text-white md:hidden"
              >
                {mobileMenuOpen ? <X className="h-4 w-4" aria-hidden="true" /> : <Menu className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
          </div>

          {/* Mobile Navigation Drawer */}
          {mobileMenuOpen && (
            <div className="animate-panel-in border-t border-white/[0.08] bg-[#0B0F1A]/90 px-5 py-4 backdrop-blur-2xl md:hidden">
              <div className="flex flex-col gap-1.5 text-sm text-[#9DA6BE]">
                {viewMode === 'overview' ? (
                  <>
                    <a
                      href="#capacidades"
                      onClick={() => setMobileMenuOpen(false)}
                      className="rounded-xl px-3 py-2 hover:bg-white/[0.06] hover:text-white"
                    >
                      Capacidades
                    </a>
                    <a
                      href="#diagnostico"
                      onClick={() => setMobileMenuOpen(false)}
                      className="rounded-xl px-3 py-2 hover:bg-white/[0.06] hover:text-white"
                    >
                      Diagnóstico
                    </a>
                    <a
                      href="#copiloto"
                      onClick={() => setMobileMenuOpen(false)}
                      className="rounded-xl px-3 py-2 hover:bg-white/[0.06] hover:text-white"
                    >
                      Copiloto
                    </a>
                    <a
                      href="#pipeline"
                      onClick={() => setMobileMenuOpen(false)}
                      className="rounded-xl px-3 py-2 hover:bg-white/[0.06] hover:text-white"
                    >
                      Mini-CRM
                    </a>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setViewMode('overview');
                        setMobileMenuOpen(false);
                      }}
                      className="rounded-xl px-3 py-2 text-left hover:bg-white/[0.06] hover:text-white"
                    >
                      Visão Geral (Landing)
                    </button>
                    {workspaceTabs.map((t) => (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => {
                          setActiveTab(t.key);
                          setMobileMenuOpen(false);
                        }}
                        className={`flex items-center justify-between rounded-xl px-3 py-2 text-left ${
                          activeTab === t.key
                            ? 'bg-indigo-500/20 font-medium text-white'
                            : 'hover:bg-white/[0.06] hover:text-white'
                        }`}
                      >
                        <span>{t.label}</span>
                        {t.count !== undefined && (
                          <span className="font-mono-tabular text-xs text-[#9DA6BE]">{t.count}</span>
                        )}
                      </button>
                    ))}
                  </>
                )}
              </div>
            </div>
          )}
        </header>

        {/* Main Content */}
        {viewMode === 'overview' ? (
          <main className="animate-panel-in flex-1">
            <LandingOverview onOpenWorkspace={handleOpenWorkspace} />
          </main>
        ) : (
          <main className="animate-panel-in mx-auto w-full max-w-[1440px] flex-1 space-y-5 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
            {/* Liquid Glass Workspace Header */}
            <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-5 lg:flex-row lg:items-end lg:justify-between">
              <div className="space-y-1">
                <h1 className="font-display text-2xl font-semibold tracking-[-0.02em] text-white">
                  Workspace de Prospecção
                </h1>
                <p className="text-xs text-[#9DA6BE]">
                  Campanha: <span className="text-[#F5F7FF]">{campaignName}</span>{' '}
                  <span aria-hidden="true" className="mx-1 text-white/20">
                    ·
                  </span>{' '}
                  Modo: <span className="text-[#F5F7FF]">{prospectingMode === 'local' ? 'Local' : 'Corporativo'}</span>{' '}
                  <span aria-hidden="true" className="mx-1 text-white/20">
                    ·
                  </span>{' '}
                  Fonte: <span className="font-mono-tabular text-[#F5F7FF]">{source}</span>
                </p>
              </div>

              {/* Liquid Glass Segmented Tab Switcher + Quick Site Verifier */}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <nav
                  aria-label="Módulos do Workspace"
                  className="surface-card flex items-center gap-1 overflow-x-auto rounded-2xl p-1"
                >
                  {workspaceTabs.map((t) => {
                    const isActive = activeTab === t.key;
                    return (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => setActiveTab(t.key)}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-all duration-200 active:scale-[0.97] whitespace-nowrap shrink-0 ${
                          isActive
                            ? 'border border-white/[0.16] bg-white/[0.12] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                            : 'border border-transparent text-[#9DA6BE] hover:bg-white/[0.05] hover:text-white'
                        }`}
                      >
                        <span>{t.label}</span>
                        {t.count !== undefined && (
                          <span
                            className={`font-mono-tabular text-[11px] ${
                              isActive ? 'text-indigo-200' : 'text-[#6C758F]'
                            }`}
                          >
                            {t.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>

                <button
                  type="button"
                  onClick={() => handleInspectSite({ url: '' })}
                  className="liquid-btn-glass inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-[#F5F7FF] whitespace-nowrap shrink-0"
                >
                  <Globe className="h-3.5 w-3.5 text-indigo-300" aria-hidden="true" />
                  Testar URL
                </button>
              </div>
            </div>

            {/* Global Advanced Filter Bar */}
            <WorkspaceFilterBar
              filters={workspaceFilters}
              onChange={setWorkspaceFilters}
              activeDataset={activeFilterScope.dataset}
              filteredCount={activeFilterScope.filteredCount}
              scopeLabel={activeFilterScope.label}
            />

            {runStatusMsg && (
              <div className="surface-card animate-panel-in flex items-center justify-between gap-3 rounded-2xl border-indigo-400/35 px-4 py-3 text-xs text-[#F5F7FF] sm:text-sm">
                <span>{runStatusMsg}</span>
                <button
                  type="button"
                  onClick={() => setRunStatusMsg(null)}
                  aria-label="Dispensar aviso"
                  className="text-[#9DA6BE] hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {runErrorMsg && (
              <div className="animate-panel-in flex items-center justify-between gap-3 rounded-2xl border border-rose-400/35 bg-rose-950/35 px-4 py-3 text-xs text-rose-200 backdrop-blur-xl sm:text-sm">
                <span>{runErrorMsg}</span>
                <button
                  type="button"
                  onClick={() => setRunErrorMsg(null)}
                  aria-label="Dispensar erro"
                  className="text-rose-300 hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Animated Active Module Viewport */}
            <div key={activeTab} className="animate-panel-in">
              {activeTab === 'extract' && (
                <ExtractTab
                  leads={filteredExtractedLeads}
                  totalLeadsCount={leads.length}
                  activeFileLabel={activeFileLabel}
                  campaignName={campaignName}
                  offerPitch={offerPitch}
                  running={running}
                  hasActiveFilters={hasActiveFilters}
                  selectedSiteStatuses={workspaceFilters.siteStatuses}
                  onToggleSiteStatus={handleToggleSiteStatusFilter}
                  onResetFilters={handleResetFilters}
                  onOpenConfig={() => setConfigDrawerOpen(true)}
                  onSendToCrm={handleSendToCrm}
                  onInspectSite={handleInspectSite}
                />
              )}

              {activeTab === 'copilot' && (
                <CopilotTab
                  queue={filteredCopilotQueue}
                  totalQueueCount={copilotQueue.length}
                  hasActiveFilters={hasActiveFilters}
                  onResetFilters={handleResetFilters}
                  safeStatus={safeStatus}
                  offerPitch={offerPitch}
                  onOfferPitchChange={setOfferPitch}
                  followupHours={followupHours}
                  allowLandlineWa={allowLandlineWa}
                  onAllowLandlineWaChange={setAllowLandlineWa}
                  onOpenConfig={() => setConfigDrawerOpen(true)}
                  onRefresh={refreshCrmAndStats}
                  onInspectSite={handleInspectSite}
                />
              )}

              {activeTab === 'kanban' && (
                <KanbanTab
                  leads={filteredCrmLeads}
                  totalLeadsCount={crmLeads.length}
                  hasActiveFilters={hasActiveFilters}
                  onResetFilters={handleResetFilters}
                  statuses={bootstrap?.crmStatuses || ['pronto', 'contatado', 'em_conversa', 'convertido', 'descartado']}
                  statusLabels={
                    bootstrap?.crmStatusLabels || {
                      pronto: 'Pronto para envio',
                      contatado: 'Contatado',
                      em_conversa: 'Em conversa',
                      convertido: 'Convertido',
                      descartado: 'Descartado',
                    }
                  }
                  onOpenConfig={() => setConfigDrawerOpen(true)}
                  onRefresh={refreshCrmAndStats}
                  onInspectSite={handleInspectSite}
                />
              )}

              {activeTab === 'followup' && (
                <FollowupTab
                  dueLeads={filteredDueFollowups}
                  totalDueCount={dueFollowups.length}
                  hasActiveFilters={hasActiveFilters}
                  onResetFilters={handleResetFilters}
                  safeStatus={safeStatus}
                  offerPitch={offerPitch}
                  followupHours={followupHours}
                  allowOverrideSafe={false}
                  allowLandlineWa={allowLandlineWa}
                  onOpenConfig={() => setConfigDrawerOpen(true)}
                  onRefresh={refreshCrmAndStats}
                  onInspectSite={handleInspectSite}
                />
              )}

              {activeTab === 'metrics' && (
                <MetricsTab
                  metrics={effectiveMetrics}
                  hasActiveFilters={hasActiveFilters}
                  onResetFilters={handleResetFilters}
                  onOpenConfig={() => setConfigDrawerOpen(true)}
                />
              )}

              {activeTab === 'ai' && (
                <AiHubTab
                  extractedLeads={filteredExtractedLeads}
                  crmLeads={filteredCrmLeads}
                  offerPitch={offerPitch}
                  onApplyOfferPitch={(newPitch) => {
                    setOfferPitch(newPitch);
                    setRunStatusMsg('Pitch extraído do documento foi aplicado ao Copiloto WhatsApp.');
                  }}
                />
              )}
            </div>
          </main>
        )}
      </div>

      {/* Live Website Verifier Modal */}
      <SiteVerifierModal
        open={verifierOpen}
        target={verifierTarget}
        onClose={() => setVerifierOpen(false)}
        onAuditCompleted={handleAuditCompleted}
        onCrmUpdated={refreshCrmAndStats}
      />

      {/* Slide-over Operation & Safe Mode Drawer */}
      <ConfigDrawer
        open={configDrawerOpen}
        onClose={() => setConfigDrawerOpen(false)}
        bootstrap={bootstrap}
        prospectingMode={prospectingMode}
        onProspectingModeChange={setProspectingMode}
        campaignName={campaignName}
        onCampaignNameChange={setCampaignName}
        queriesText={queriesText}
        onQueriesTextChange={setQueriesText}
        source={source}
        onSourceChange={setSource}
        limitPerQuery={limitPerQuery}
        onLimitPerQueryChange={setLimitPerQuery}
        outputFilename={outputFilename}
        onOutputFilenameChange={setOutputFilename}
        autoSaveCrm={autoSaveCrm}
        onAutoSaveCrmChange={setAutoSaveCrm}
        checkLiveSites={checkLiveSites}
        onCheckLiveSitesChange={setCheckLiveSites}
        scrapeSiteContacts={scrapeSiteContacts}
        onScrapeSiteContactsChange={setScrapeSiteContacts}
        enableCnpjEnrichment={enableCnpjEnrichment}
        onEnableCnpjEnrichmentChange={setEnableCnpjEnrichment}
        allowCatchAll={allowCatchAll}
        onAllowCatchAllChange={setAllowCatchAll}
        useCache={useCache}
        onUseCacheChange={setUseCache}
        cacheTtlDays={cacheTtlDays}
        onCacheTtlDaysChange={setCacheTtlDays}
        warmupLevel={warmupLevel}
        onWarmupLevelChange={setWarmupLevel}
        followupHours={followupHours}
        onFollowupHoursChange={setFollowupHours}
        bhStart={bhStart}
        onBhStartChange={setBhStart}
        bhEnd={bhEnd}
        onBhEndChange={setBhEnd}
        allowSat={allowSat}
        onAllowSatChange={setAllowSat}
        allowSun={allowSun}
        onAllowSunChange={setAllowSun}
        minDelaySec={minDelaySec}
        onMinDelaySecChange={setMinDelaySec}
        savedExports={savedExports}
        selectedExport={selectedExport}
        onSelectedExportChange={setSelectedExport}
        onLoadSavedExport={handleLoadSavedExport}
        sidebarNotice={sidebarNotice}
        running={running}
        onRunPipeline={handleRunPipeline}
      />
    </div>
  );
}
