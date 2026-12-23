import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileSpreadsheet,
  FolderOpen,
  Globe,
  MapPin,
  MessageCircle,
  Play,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import type { BootstrapData, SavedExportMeta } from '../types.ts';

type DrawerSection = 'extract' | 'safemode' | 'exports';

interface ConfigDrawerProps {
  open: boolean;
  onClose: () => void;
  bootstrap: BootstrapData | null;
  prospectingMode: 'local' | 'corporate';
  onProspectingModeChange: (v: 'local' | 'corporate') => void;
  campaignName: string;
  onCampaignNameChange: (v: string) => void;
  queriesText: string;
  onQueriesTextChange: (v: string) => void;
  source: 'auto' | 'overpass' | 'outscraper';
  onSourceChange: (v: 'auto' | 'overpass' | 'outscraper') => void;
  limitPerQuery: number;
  onLimitPerQueryChange: (v: number) => void;
  outputFilename: string;
  onOutputFilenameChange: (v: string) => void;
  autoSaveCrm: boolean;
  onAutoSaveCrmChange: (v: boolean) => void;
  checkLiveSites: boolean;
  onCheckLiveSitesChange: (v: boolean) => void;
  scrapeSiteContacts: boolean;
  onScrapeSiteContactsChange: (v: boolean) => void;
  enableCnpjEnrichment: boolean;
  onEnableCnpjEnrichmentChange: (v: boolean) => void;
  allowCatchAll: boolean;
  onAllowCatchAllChange: (v: boolean) => void;
  useCache: boolean;
  onUseCacheChange: (v: boolean) => void;
  cacheTtlDays: number;
  onCacheTtlDaysChange: (v: number) => void;
  warmupLevel: string;
  onWarmupLevelChange: (v: string) => void;
  followupHours: number;
  onFollowupHoursChange: (v: number) => void;
  bhStart: number;
  onBhStartChange: (v: number) => void;
  bhEnd: number;
  onBhEndChange: (v: number) => void;
  allowSat: boolean;
  onAllowSatChange: (v: boolean) => void;
  allowSun: boolean;
  onAllowSunChange: (v: boolean) => void;
  minDelaySec: number;
  onMinDelaySecChange: (v: number) => void;
  savedExports: SavedExportMeta[];
  selectedExport: string;
  onSelectedExportChange: (v: string) => void;
  onLoadSavedExport: (toCrm: boolean, filenameOverride?: string) => Promise<void>;
  sidebarNotice: string | null;
  running: boolean;
  onRunPipeline: () => Promise<void>;
}

interface ToggleSwitchRowProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

function ToggleSwitchRow({ label, description, checked, onChange }: ToggleSwitchRowProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="liquid-well flex w-full items-center justify-between gap-4 rounded-xl px-3.5 py-2.5 text-left transition hover:border-white/[0.18] hover:bg-white/[0.04] active:scale-[0.99]"
    >
      <div className="min-w-0">
        <div className="text-xs font-medium text-[#F4F5F8]">{label}</div>
        {description && <div className="mt-0.5 text-[11px] leading-snug text-[#64697B]">{description}</div>}
      </div>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-all duration-200 ${
          checked
            ? 'border-indigo-400/70 bg-indigo-500 shadow-[0_0_12px_rgba(99,102,241,0.45)]'
            : 'border-white/[0.14] bg-white/[0.08]'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform duration-200 ${
            checked ? 'translate-x-[18px]' : 'translate-x-[2px]'
          }`}
        />
      </span>
    </button>
  );
}

const QUERY_TEMPLATES: ReadonlyArray<{ label: string; lines: string }> = [
  {
    label: 'Clínicas',
    lines: 'Clínicas Odontológicas em Campinas, SP\nClínicas de Estética em Curitiba, PR\nClínicas Veterinárias em Belo Horizonte, MG',
  },
  {
    label: 'Gastronomia',
    lines: 'Restaurantes em Pinheiros, São Paulo, SP\nHamburguerias em Florianópolis, SC\nCafeterias em Porto Alegre, RS',
  },
  {
    label: 'Serviços B2B',
    lines: 'Escritórios de Contabilidade em São Paulo, SP\nAgências de Marketing Digital em Curitiba, PR\nConsultorias Empresariais em Campinas, SP',
  },
];

const LIMIT_PRESETS = [10, 20, 50, 100];
const FOLLOWUP_OPTIONS = [
  { hours: 24, label: '24h', hint: 'Agressivo' },
  { hours: 48, label: '48h', hint: 'Recomendado' },
  { hours: 72, label: '72h', hint: 'Consultivo' },
];

export function ConfigDrawer({
  open,
  onClose,
  bootstrap,
  prospectingMode,
  onProspectingModeChange,
  campaignName,
  onCampaignNameChange,
  queriesText,
  onQueriesTextChange,
  source,
  onSourceChange,
  limitPerQuery,
  onLimitPerQueryChange,
  outputFilename,
  onOutputFilenameChange,
  autoSaveCrm,
  onAutoSaveCrmChange,
  checkLiveSites,
  onCheckLiveSitesChange,
  scrapeSiteContacts,
  onScrapeSiteContactsChange,
  enableCnpjEnrichment,
  onEnableCnpjEnrichmentChange,
  allowCatchAll,
  onAllowCatchAllChange,
  useCache,
  onUseCacheChange,
  cacheTtlDays,
  onCacheTtlDaysChange,
  warmupLevel,
  onWarmupLevelChange,
  followupHours,
  onFollowupHoursChange,
  bhStart,
  onBhStartChange,
  bhEnd,
  onBhEndChange,
  allowSat,
  onAllowSatChange,
  allowSun,
  onAllowSunChange,
  minDelaySec,
  onMinDelaySecChange,
  savedExports,
  selectedExport,
  onSelectedExportChange,
  onLoadSavedExport,
  sidebarNotice,
  running,
  onRunPipeline,
}: ConfigDrawerProps) {
  const [section, setSection] = useState<DrawerSection>('extract');
  const [showAdvanced, setShowAdvanced] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const parsedQueryCount = useMemo(
    () =>
      queriesText
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#')).length,
    [queriesText],
  );

  const estimatedMaxLeads = parsedQueryCount * limitPerQuery;
  const limitFillPct = Math.max(0, Math.min(100, ((limitPerQuery - 5) / (200 - 5)) * 100));
  const delayFillPct = Math.max(0, Math.min(100, ((minDelaySec - 15) / (300 - 15)) * 100));

  const warmupEntries = useMemo(() => {
    const presets = bootstrap?.warmupPresets || {
      iniciante_10: { label: 'Iniciante / Chip Novo (10/dia)', daily_limit: 10 },
      crescimento_20: { label: 'Em Aquecimento (20/dia)', daily_limit: 20 },
      aquecido_40: { label: 'Conta Aquecida (40/dia)', daily_limit: 40 },
    };
    return Object.entries(presets);
  }, [bootstrap?.warmupPresets]);

  const currentWarmupLimit =
    warmupEntries.find(([k]) => k === warmupLevel)?.[1]?.daily_limit ?? 10;

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Configuração da Operação"
    >
      <div
        className="animate-backdrop-in fixed inset-0 bg-black/60 backdrop-blur-md"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="liquid-glass-sheet animate-drawer-in relative z-10 flex h-full w-full max-w-[520px] flex-col border-l border-white/[0.14] text-[#F4F5F8]">
        {/* Refined Header */}
        <div className="border-b border-white/[0.08] px-5 pb-4 pt-5 sm:px-6">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-indigo-400" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold tracking-tight text-white">
                  Configuração da Operação
                </h2>
              </div>
              <p className="text-xs text-[#9499AB]">
                Defina o escopo de captação, proteção anti-ban e bases salvas.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar configuração"
              className="liquid-btn-glass inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#9499AB] hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* 3-Section Drawer Switcher */}
          <div
            role="tablist"
            aria-label="Seções de configuração"
            className="liquid-well mt-4 grid grid-cols-3 gap-1 rounded-xl p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={section === 'extract'}
              onClick={() => setSection('extract')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition duration-200 active:scale-[0.97] whitespace-nowrap ${
                section === 'extract'
                  ? 'border border-white/[0.16] bg-white/[0.12] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                  : 'border border-transparent text-[#9499AB] hover:bg-white/[0.04] hover:text-white'
              }`}
            >
              <Globe className={`h-3.5 w-3.5 ${section === 'extract' ? 'text-indigo-300' : ''}`} aria-hidden="true" />
              Extração
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={section === 'safemode'}
              onClick={() => setSection('safemode')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition duration-200 active:scale-[0.97] whitespace-nowrap ${
                section === 'safemode'
                  ? 'border border-white/[0.16] bg-white/[0.12] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                  : 'border border-transparent text-[#9499AB] hover:bg-white/[0.04] hover:text-white'
              }`}
            >
              <ShieldCheck
                className={`h-3.5 w-3.5 ${section === 'safemode' ? 'text-emerald-400' : ''}`}
                aria-hidden="true"
              />
              Modo Seguro
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={section === 'exports'}
              onClick={() => setSection('exports')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition duration-200 active:scale-[0.97] whitespace-nowrap ${
                section === 'exports'
                  ? 'border border-white/[0.16] bg-white/[0.12] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                  : 'border border-transparent text-[#9499AB] hover:bg-white/[0.04] hover:text-white'
              }`}
            >
              <FileSpreadsheet
                className={`h-3.5 w-3.5 ${section === 'exports' ? 'text-amber-400' : ''}`}
                aria-hidden="true"
              />
              Planilhas
              {savedExports.length > 0 && (
                <span className="font-mono-tabular text-[11px] opacity-70">{savedExports.length}</span>
              )}
            </button>
          </div>
        </div>

        {/* Scrollable Section Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          <div key={section} className="animate-panel-in">
          {/* SECTION 1: EXTRACTION */}
          {section === 'extract' && (
            <div className="space-y-5">
              {/* Modo de Prospecção Cards */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#9499AB]">Modo de Prospecção</label>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    aria-pressed={prospectingMode === 'local'}
                    onClick={() => onProspectingModeChange('local')}
                    className={`flex flex-col items-start gap-1 rounded-xl border p-3.5 text-left transition duration-200 active:scale-[0.98] ${
                      prospectingMode === 'local'
                        ? 'border-indigo-400/55 bg-indigo-500/18 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_8px_20px_-10px_rgba(99,102,241,0.55)]'
                        : 'liquid-well hover:border-white/[0.18] hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                        <MessageCircle className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                        Local · WhatsApp
                      </span>
                      <span
                        className={`h-2 w-2 rounded-full transition ${
                          prospectingMode === 'local'
                            ? 'bg-indigo-400 shadow-[0_0_8px_rgba(129,140,248,0.85)]'
                            : 'bg-white/15'
                        }`}
                      />
                    </div>
                    <span className="text-[11px] leading-snug text-[#9499AB]">
                      Inclui empresas sem site ou só com redes sociais.
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={prospectingMode === 'corporate'}
                    onClick={() => onProspectingModeChange('corporate')}
                    className={`flex flex-col items-start gap-1 rounded-xl border p-3.5 text-left transition duration-200 active:scale-[0.98] ${
                      prospectingMode === 'corporate'
                        ? 'border-indigo-400/55 bg-indigo-500/18 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_8px_20px_-10px_rgba(99,102,241,0.55)]'
                        : 'liquid-well hover:border-white/[0.18] hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                        <Building2 className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
                        Corporativo · E-mail
                      </span>
                      <span
                        className={`h-2 w-2 rounded-full transition ${
                          prospectingMode === 'corporate'
                            ? 'bg-indigo-400 shadow-[0_0_8px_rgba(129,140,248,0.85)]'
                            : 'bg-white/15'
                        }`}
                      />
                    </div>
                    <span className="text-[11px] leading-snug text-[#9499AB]">
                      Foco em domínios ativos e validação de registro MX.
                    </span>
                  </button>
                </div>
              </div>

              {/* Campanha & Arquivo */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="cfg-campaign" className="mb-1.5 block text-xs font-medium text-[#9499AB]">
                    Nome da Campanha
                  </label>
                  <input
                    id="cfg-campaign"
                    type="text"
                    value={campaignName}
                    onChange={(e) => onCampaignNameChange(e.target.value)}
                    placeholder="ex.: clinicas_sp"
                    className="liquid-well w-full rounded-xl px-3 py-2.5 text-xs text-[#F4F5F8] placeholder-[#64697B] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-filename" className="mb-1.5 block text-xs font-medium text-[#9499AB]">
                    Arquivo de Saída (.xlsx)
                  </label>
                  <input
                    id="cfg-filename"
                    type="text"
                    value={outputFilename}
                    onChange={(e) => onOutputFilenameChange(e.target.value)}
                    placeholder="leads_qualificados.xlsx"
                    className="liquid-well font-mono-tabular w-full rounded-xl px-3 py-2.5 text-xs text-[#F4F5F8] placeholder-[#64697B] focus:outline-none"
                  />
                </div>
              </div>

              {/* Buscas (Query List + Quick Templates) */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="cfg-queries" className="text-xs font-medium text-[#9499AB]">
                    Buscas por nicho e cidade <span className="text-[#64697B]">(uma por linha)</span>
                  </label>
                  <span className="font-mono-tabular text-[11px] text-indigo-300">
                    {parsedQueryCount} {parsedQueryCount === 1 ? 'consulta' : 'consultas'}
                  </span>
                </div>

                <textarea
                  id="cfg-queries"
                  rows={5}
                  value={queriesText}
                  onChange={(e) => onQueriesTextChange(e.target.value)}
                  placeholder="Clínicas Odontológicas em Campinas, SP&#10;Escritórios de Contabilidade em Curitiba, PR"
                  className="liquid-well w-full resize-y rounded-xl p-3.5 text-xs leading-relaxed text-[#F4F5F8] placeholder-[#64697B] focus:outline-none"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#64697B]">
                      <Sparkles className="h-3 w-3 text-indigo-400" aria-hidden="true" />
                      Modelos:
                    </span>
                    {QUERY_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.label}
                        type="button"
                        onClick={() => onQueriesTextChange(tpl.lines)}
                        className="liquid-btn-glass rounded-lg px-2.5 py-1 text-[11px] font-medium text-[#C8CEE2] hover:text-white"
                      >
                        {tpl.label}
                      </button>
                    ))}
                  </div>
                  {queriesText.trim() && (
                    <button
                      type="button"
                      onClick={() => onQueriesTextChange('')}
                      className="text-[11px] text-[#64697B] transition hover:text-white"
                    >
                      Limpar
                    </button>
                  )}
                </div>
              </div>

              {/* Fonte de Extração — 3 Clean Full-Label Options (Zero Truncation) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#9499AB]">Fonte de Extração</span>
                  <span className="text-[11px] text-[#64697B]">
                    {bootstrap?.hasOutscraperKey ? 'Outscraper conectado' : 'Overpass gratuito ativo'}
                  </span>
                </div>
                <div className="liquid-well grid grid-cols-3 gap-1.5 rounded-xl p-1">
                  {(
                    [
                      ['auto', 'Automático', 'Melhor fonte'],
                      ['overpass', 'Overpass', 'OpenStreetMap'],
                      ['outscraper', 'Outscraper', 'Google Maps'],
                    ] as const
                  ).map(([val, title, subtitle]) => {
                    const active = source === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onSourceChange(val)}
                        className={`rounded-lg px-2.5 py-2 text-left transition duration-200 active:scale-[0.97] ${
                          active
                            ? 'border border-white/[0.16] bg-white/[0.12] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                            : 'border border-transparent text-[#9499AB] hover:bg-white/[0.04] hover:text-white'
                        }`}
                      >
                        <div className="flex items-center gap-1 text-xs font-medium">
                          {val === 'overpass' && <MapPin className="h-3 w-3 text-emerald-400" aria-hidden="true" />}
                          <span>{title}</span>
                        </div>
                        <div className="mt-0.5 text-[10px] text-[#64697B]">{subtitle}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Limite por busca — Custom Dark Progress Slider + Quick Presets */}
              <div className="liquid-well space-y-2.5 rounded-xl p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-[#F4F5F8]">Limite por busca</div>
                    <div className="mt-0.5 text-[11px] text-[#64697B]">
                      Estimativa máxima:{' '}
                      <span className="font-mono-tabular text-[#9499AB]">{estimatedMaxLeads} leads</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {LIMIT_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => onLimitPerQueryChange(preset)}
                        className={`font-mono-tabular rounded-lg px-2 py-1 text-[11px] font-medium transition active:scale-[0.95] ${
                          limitPerQuery === preset
                            ? 'border border-indigo-400/50 bg-indigo-500/85 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]'
                            : 'border border-white/[0.08] bg-white/[0.05] text-[#9499AB] hover:bg-white/[0.1] hover:text-white'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="relative flex h-6 items-center">
                  <div className="h-1.5 w-full rounded-full bg-white/[0.1]" />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute left-0 h-1.5 rounded-full bg-gradient-to-r from-indigo-500 via-violet-400 to-sky-400 shadow-[0_0_10px_rgba(99,102,241,0.5)]"
                    style={{ width: `${limitFillPct}%` }}
                  />
                  <input
                    type="range"
                    min={5}
                    max={200}
                    step={5}
                    value={limitPerQuery}
                    aria-label="Limite por busca"
                    onChange={(e) => onLimitPerQueryChange(Number(e.target.value))}
                    className="single-range-input relative z-10 w-full"
                  />
                </div>
                <div className="font-mono-tabular flex justify-between text-[10px] text-[#64697B]">
                  <span>5</span>
                  <span className="font-semibold text-indigo-300">{limitPerQuery} por consulta</span>
                  <span>200</span>
                </div>
              </div>

              {/* Auto-save CRM Switch */}
              <ToggleSwitchRow
                label="Importar automaticamente no Mini-CRM"
                description="Salva leads novos deduplicados direto na coluna Pronto para envio."
                checked={autoSaveCrm}
                onChange={onAutoSaveCrmChange}
              />

              {/* Opções Avançadas */}
              <div className="border-t border-white/[0.08] pt-3">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  aria-expanded={showAdvanced}
                  className="flex w-full items-center justify-between rounded-lg py-1.5 text-xs font-medium text-[#9499AB] transition hover:text-white"
                >
                  <span>Auditoria, Enriquecimento &amp; Cache</span>
                  {showAdvanced ? (
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>

                {showAdvanced && (
                  <div className="animate-panel-in mt-2.5 space-y-2">
                    <ToggleSwitchRow
                      label="Verificar sites ativos e SSL"
                      description="Testa disponibilidade HTTP, certificado HTTPS e páginas estacionadas."
                      checked={checkLiveSites}
                      onChange={onCheckLiveSitesChange}
                    />
                    <ToggleSwitchRow
                      label="Raspar contatos no HTML"
                      description="Extrai e-mails, WhatsApp, redes sociais e CNPJ direto do site."
                      checked={scrapeSiteContacts}
                      onChange={onScrapeSiteContactsChange}
                    />
                    <ToggleSwitchRow
                      label="Enriquecer CNPJ / QSA via BrasilAPI"
                      description="Consulta razão social, CNAE e sócios automaticamente."
                      checked={enableCnpjEnrichment}
                      onChange={onEnableCnpjEnrichmentChange}
                    />
                    <ToggleSwitchRow
                      label="Aceitar e-mails catch-all"
                      description="Inclui domínios que aceitam qualquer endereço no modo Corporativo."
                      checked={allowCatchAll}
                      onChange={onAllowCatchAllChange}
                    />
                    <ToggleSwitchRow
                      label="Usar cache em memória"
                      description="Evita reconsultar domínios já verificados recentemente."
                      checked={useCache}
                      onChange={onUseCacheChange}
                    />

                    {useCache && (
                      <div className="liquid-well flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5">
                        <label htmlFor="cfg-cache-ttl" className="text-xs text-[#9499AB]">
                          Validade do cache (dias)
                        </label>
                        <input
                          id="cfg-cache-ttl"
                          type="number"
                          min={0}
                          max={365}
                          value={cacheTtlDays}
                          onChange={(e) => {
                            const parsed = Number.parseInt(e.target.value, 10);
                            onCacheTtlDaysChange(Number.isFinite(parsed) ? Math.min(365, Math.max(0, parsed)) : 0);
                          }}
                          className="liquid-well font-mono-tabular w-20 rounded-lg px-2.5 py-1.5 text-center text-xs text-white focus:outline-none"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 2: SAFE MODE */}
          {section === 'safemode' && (
            <div className="space-y-5">
              {/* Warm-up Preset Cards */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#9499AB]">
                  Nível de Aquecimento (Warm-up Diário)
                </label>
                <div className="space-y-2">
                  {warmupEntries.map(([key, preset]) => {
                    const active = warmupLevel === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onWarmupLevelChange(key)}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition duration-200 active:scale-[0.98] ${
                          active
                            ? 'border-emerald-400/55 bg-emerald-500/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]'
                            : 'liquid-well hover:border-white/[0.18] hover:bg-white/[0.04]'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-semibold text-white">{preset.label}</div>
                          <div className="mt-0.5 text-[11px] text-[#9499AB]">
                            Limite automático de proteção contra bloqueio de chip
                          </div>
                        </div>
                        <span className="font-mono-tabular shrink-0 text-sm font-semibold text-emerald-400">
                          {preset.daily_limit}/dia
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Follow-up Silence Window */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#9499AB]">
                  Prazo de silêncio para Retomar Hoje
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {FOLLOWUP_OPTIONS.map((opt) => {
                    const active = followupHours === opt.hours;
                    return (
                      <button
                        key={opt.hours}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onFollowupHoursChange(opt.hours)}
                        className={`rounded-xl border px-3 py-2.5 text-center transition duration-200 active:scale-[0.97] ${
                          active
                            ? 'border-indigo-400/60 bg-indigo-500/20 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
                            : 'liquid-well text-[#9499AB] hover:border-white/20 hover:text-white'
                        }`}
                      >
                        <div className="font-mono-tabular text-sm font-semibold">{opt.label}</div>
                        <div className="mt-0.5 text-[10px] text-[#64697B]">{opt.hint}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Business Hours */}
              <div className="liquid-well space-y-3 rounded-xl p-4">
                <div className="flex items-center gap-2 text-xs font-medium text-white">
                  <Clock className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
                  Janela Comercial Permitida
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="cfg-bh-start" className="mb-1 block text-[11px] text-[#9499AB]">
                      Início (hora)
                    </label>
                    <input
                      id="cfg-bh-start"
                      type="number"
                      min={6}
                      max={12}
                      value={bhStart}
                      onChange={(e) => {
                        const parsed = Number.parseInt(e.target.value, 10);
                        if (Number.isFinite(parsed)) {
                          const maxStart = Math.min(12, Math.max(6, bhEnd - 1));
                          onBhStartChange(Math.min(maxStart, Math.max(6, parsed)));
                        }
                      }}
                      className="liquid-well font-mono-tabular w-full rounded-lg px-3 py-2 text-xs text-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="cfg-bh-end" className="mb-1 block text-[11px] text-[#9499AB]">
                      Encerramento (hora)
                    </label>
                    <input
                      id="cfg-bh-end"
                      type="number"
                      min={15}
                      max={22}
                      value={bhEnd}
                      onChange={(e) => {
                        const parsed = Number.parseInt(e.target.value, 10);
                        if (Number.isFinite(parsed)) {
                          const minEnd = Math.max(15, Math.min(22, bhStart + 1));
                          onBhEndChange(Math.min(22, Math.max(minEnd, parsed)));
                        }
                      }}
                      className="liquid-well font-mono-tabular w-full rounded-lg px-3 py-2 text-xs text-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <ToggleSwitchRow
                    label="Permitir sábados (até 13h)"
                    checked={allowSat}
                    onChange={onAllowSatChange}
                  />
                  <ToggleSwitchRow
                    label="Permitir domingos"
                    checked={allowSun}
                    onChange={onAllowSunChange}
                  />
                </div>
              </div>

              {/* Delay Slider */}
              <div className="liquid-well space-y-2.5 rounded-xl p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#F4F5F8]">Cooldown mínimo entre envios</span>
                  <span className="font-mono-tabular font-semibold text-indigo-300">{minDelaySec}s</span>
                </div>
                <div className="relative flex h-6 items-center">
                  <div className="h-1.5 w-full rounded-full bg-white/[0.1]" />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute left-0 h-1.5 rounded-full bg-gradient-to-r from-indigo-500 via-violet-400 to-sky-400 shadow-[0_0_10px_rgba(99,102,241,0.5)]"
                    style={{ width: `${delayFillPct}%` }}
                  />
                  <input
                    type="range"
                    min={15}
                    max={300}
                    step={5}
                    value={minDelaySec}
                    aria-label="Delay mínimo entre envios em segundos"
                    onChange={(e) => onMinDelaySecChange(Number(e.target.value))}
                    className="single-range-input relative z-10 w-full"
                  />
                </div>
                <div className="font-mono-tabular flex justify-between text-[10px] text-[#64697B]">
                  <span>15s</span>
                  <span>Recomendado: 45s–90s</span>
                  <span>300s</span>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 3: SAVED EXPORTS */}
          {section === 'exports' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-semibold text-white">Planilhas Salvas na Sessão</h3>
                <p className="mt-1 text-xs text-[#9499AB]">
                  Recarregue bases extraídas anteriormente no Workspace ou importe direto para o Mini-CRM.
                </p>
              </div>

              {savedExports.length > 0 ? (
                <div className="space-y-2.5">
                  {savedExports.map((exp) => {
                    const isSelected = selectedExport === exp.filename;
                    return (
                      <div
                        key={exp.filename}
                        onClick={() => onSelectedExportChange(exp.filename)}
                        className={`cursor-pointer space-y-3 rounded-xl border p-3.5 transition duration-200 ${
                          isSelected
                            ? 'border-indigo-400/55 bg-indigo-500/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]'
                            : 'liquid-well hover:border-white/[0.18] hover:bg-white/[0.04]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-mono-tabular truncate text-xs font-medium text-white">
                              {exp.filename}
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#64697B]">
                              <span className="font-mono-tabular text-[#9499AB]">{exp.count} leads</span>
                              {exp.createdAt ? ` · ${exp.createdAt.slice(0, 16).replace('T', ' ')}` : ''}
                            </div>
                          </div>
                          <FileSpreadsheet className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onLoadSavedExport(false, exp.filename);
                            }}
                            className="liquid-btn-glass inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#F4F5F8]"
                          >
                            <FolderOpen className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
                            Carregar Base
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onLoadSavedExport(true, exp.filename);
                            }}
                            className="liquid-btn-glass inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#F4F5F8]"
                          >
                            <Send className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                            Enviar ao CRM
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="liquid-well rounded-xl p-6 text-center">
                  <FileSpreadsheet className="mx-auto h-6 w-6 text-[#64697B]" aria-hidden="true" />
                  <p className="mt-2 text-xs font-medium text-[#F4F5F8]">Nenhuma planilha salva ainda</p>
                  <p className="mt-1 text-[11px] text-[#64697B]">
                    Ao executar uma extração, o arquivo .xlsx aparece automaticamente aqui.
                  </p>
                </div>
              )}

              {sidebarNotice && (
                <div className="animate-panel-in rounded-xl border border-emerald-400/35 bg-emerald-950/35 px-3.5 py-2.5 text-xs text-emerald-300">
                  {sidebarNotice}
                </div>
              )}
            </div>
          )}
          </div>
        </div>

        {/* Sticky Operational Summary & Primary CTA Footer */}
        <div className="space-y-3 border-t border-white/[0.08] bg-[#080B14]/70 px-5 py-4 backdrop-blur-xl sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9499AB]">
            <span>
              <span className="font-mono-tabular font-semibold text-white">{parsedQueryCount}</span> busca(s){' '}
              <span aria-hidden="true" className="mx-1 text-white/20">
                ·
              </span>{' '}
              até <span className="font-mono-tabular font-semibold text-white">{estimatedMaxLeads}</span> leads
            </span>
            <span className="font-mono-tabular text-[#64697B]">
              {prospectingMode === 'local' ? 'Local' : 'Corp.'} · {currentWarmupLimit}/dia · {bhStart}h–{bhEnd}h
            </span>
          </div>

          <button
            type="button"
            disabled={running || parsedQueryCount === 0}
            onClick={onRunPipeline}
            className="liquid-btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            {running ? 'Executando Extração...' : 'Executar Extração'}
          </button>
        </div>
      </aside>
    </div>
  );
}
