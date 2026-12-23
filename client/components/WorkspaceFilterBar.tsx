import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Filter, MessageCircle, RotateCcw, Search, Sparkles, X } from 'lucide-react';
import {
  countActiveWorkspaceFilters,
  DEFAULT_WORKSPACE_FILTERS,
  DIGITAL_PAIN_STATUSES,
  resolveLeadStatusKey,
  SITE_STATUS_FILTER_OPTIONS,
  type DigitalStatusFilterKey,
  type FilterableLead,
  type WorkspaceFilters,
} from '../types.ts';

interface WorkspaceFilterBarProps {
  filters: WorkspaceFilters;
  onChange: (next: WorkspaceFilters) => void;
  activeDataset: FilterableLead[];
  filteredCount: number;
  scopeLabel: string;
}

const SCORE_PRESETS: ReadonlyArray<{ label: string; min: number; max: number }> = [
  { label: 'Todos', min: 0, max: 100 },
  { label: 'Alta 70–100', min: 70, max: 100 },
  { label: 'Média 40–69', min: 40, max: 69 },
  { label: 'Baixa 0–39', min: 0, max: 39 },
];

export function WorkspaceFilterBar({
  filters,
  onChange,
  activeDataset,
  filteredCount,
  scopeLabel,
}: WorkspaceFilterBarProps) {
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const activeFilterCount = countActiveWorkspaceFilters(filters);
  const totalCount = activeDataset.length;

  const statusCounts = useMemo(() => {
    const counts: Record<DigitalStatusFilterKey, number> = {
      sem_site: 0,
      site_sem_ssl: 0,
      site_fora_do_ar: 0,
      site_desatualizado: 0,
      site_irrelevante: 0,
      apenas_agregador: 0,
      site_ok: 0,
    };
    for (const lead of activeDataset) {
      const key = resolveLeadStatusKey(lead);
      if (key) {
        counts[key] += 1;
      }
    }
    return counts;
  }, [activeDataset]);

  const isPainPresetActive =
    filters.siteStatuses.length === DIGITAL_PAIN_STATUSES.length &&
    DIGITAL_PAIN_STATUSES.every((s) => filters.siteStatuses.includes(s));

  const toggleStatus = (key: DigitalStatusFilterKey) => {
    const exists = filters.siteStatuses.includes(key);
    const nextStatuses = exists
      ? filters.siteStatuses.filter((s) => s !== key)
      : [...filters.siteStatuses, key];
    onChange({ ...filters, siteStatuses: nextStatuses });
  };

  const togglePainPreset = () => {
    if (isPainPresetActive) {
      onChange({ ...filters, siteStatuses: [] });
    } else {
      onChange({ ...filters, siteStatuses: [...DIGITAL_PAIN_STATUSES] });
    }
  };

  const handleMinScoreChange = (val: number) => {
    const clamped = Math.max(0, Math.min(100, Number.isFinite(val) ? val : 0));
    onChange({
      ...filters,
      scoreMin: Math.min(clamped, filters.scoreMax),
    });
  };

  const handleMaxScoreChange = (val: number) => {
    const clamped = Math.max(0, Math.min(100, Number.isFinite(val) ? val : 100));
    onChange({
      ...filters,
      scoreMax: Math.max(clamped, filters.scoreMin),
    });
  };

  const handleReset = () => {
    onChange({ ...DEFAULT_WORKSPACE_FILTERS });
  };

  return (
    <section
      aria-label="Filtros avançados globais do Workspace"
      className="surface-card rounded-2xl p-4 sm:p-5"
    >
      {/* Top Bar Summary Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#F5F7FF]">
            <Filter className="h-3.5 w-3.5 text-indigo-300" aria-hidden="true" />
            Filtros Avançados
          </span>
          <span aria-hidden="true" className="text-white/20">
            ·
          </span>
          <span className="text-[#9DA6BE]">
            Escopo global ({scopeLabel}):{' '}
            <span className="font-mono-tabular font-semibold text-white">{filteredCount}</span>
            <span className="text-[#6C758F]"> / </span>
            <span className="font-mono-tabular text-[#9DA6BE]">{totalCount}</span>
          </span>
          {activeFilterCount > 0 && (
            <>
              <span aria-hidden="true" className="text-white/20">
                ·
              </span>
              <span className="font-mono-tabular text-indigo-300">
                {activeFilterCount} filtro(s) ativo(s)
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={handleReset}
              className="liquid-btn-glass inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-[#F5F7FF] whitespace-nowrap"
            >
              <RotateCcw className="h-3 w-3 text-[#9DA6BE]" aria-hidden="true" />
              Limpar filtros
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileExpanded((prev) => !prev)}
            aria-expanded={mobileExpanded}
            className="liquid-btn-glass inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-[#F5F7FF] lg:hidden whitespace-nowrap"
          >
            {mobileExpanded ? 'Recolher' : 'Filtrar'}
            {mobileExpanded ? (
              <ChevronUp className="h-3.5 w-3.5 text-[#9DA6BE]" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-[#9DA6BE]" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Filter Controls Body */}
      <div className={`${mobileExpanded ? 'mt-4 block animate-panel-in' : 'hidden'} space-y-4 lg:mt-4 lg:block`}>
        {/* Row 1: Search + WhatsApp Toggle + Score Range */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Global Search */}
          <div className="flex flex-col justify-between gap-2 lg:col-span-5">
            <label htmlFor="workspace-global-search" className="text-[11px] font-medium text-[#9DA6BE]">
              Busca rápida (empresa, cidade, nicho, domínio ou CNPJ)
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="liquid-well relative flex-1 rounded-xl">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6C758F]"
                  aria-hidden="true"
                />
                <input
                  id="workspace-global-search"
                  type="text"
                  value={filters.searchTerm}
                  onChange={(e) => onChange({ ...filters, searchTerm: e.target.value })}
                  placeholder="Filtrar leads em todo o Workspace..."
                  className="w-full bg-transparent py-2 pl-9 pr-8 text-xs text-[#F5F7FF] placeholder-[#6C758F] focus:outline-none"
                />
                {filters.searchTerm && (
                  <button
                    type="button"
                    onClick={() => onChange({ ...filters, searchTerm: '' })}
                    aria-label="Limpar busca"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6C758F] hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <button
                type="button"
                aria-pressed={filters.onlyWhatsapp}
                onClick={() => onChange({ ...filters, onlyWhatsapp: !filters.onlyWhatsapp })}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-all duration-150 active:scale-[0.97] whitespace-nowrap shrink-0 ${
                  filters.onlyWhatsapp
                    ? 'border-emerald-400/55 bg-emerald-500/18 text-emerald-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                    : 'border-white/[0.1] bg-white/[0.03] text-[#9DA6BE] hover:border-white/22 hover:text-white'
                }`}
              >
                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Com WhatsApp
              </button>
            </div>
          </div>

          {/* Commercial Score Range */}
          <div className="liquid-well space-y-2 rounded-xl px-3.5 py-2.5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[11px]">
                <span className="font-medium text-[#9DA6BE]">Faixa de Score Comercial</span>
                <span className="font-mono-tabular font-semibold text-indigo-300">
                  {filters.scoreMin} – {filters.scoreMax} pts
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {SCORE_PRESETS.map((preset) => {
                  const isActive = filters.scoreMin === preset.min && filters.scoreMax === preset.max;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => onChange({ ...filters, scoreMin: preset.min, scoreMax: preset.max })}
                      className={`rounded-lg px-2 py-0.5 text-[11px] font-medium transition-all duration-150 active:scale-[0.96] whitespace-nowrap ${
                        isActive
                          ? 'bg-indigo-500 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]'
                          : 'text-[#9DA6BE] hover:bg-white/[0.08] hover:text-white'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-3 pt-0.5">
              <div className="flex items-center gap-1.5 shrink-0">
                <label htmlFor="score-range-min" className="text-[10px] text-[#6C758F]">
                  Mín
                </label>
                <input
                  id="score-range-min"
                  type="number"
                  min={0}
                  max={filters.scoreMax}
                  step={5}
                  value={filters.scoreMin}
                  onChange={(e) => handleMinScoreChange(Number(e.target.value))}
                  className="font-mono-tabular w-14 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2 py-1 text-center text-xs text-[#F5F7FF] focus:border-indigo-400/70 focus:outline-none"
                />
              </div>

              {/* Dual Range Track */}
              <div className="relative flex h-6 flex-1 items-center">
                <div className="h-1.5 w-full rounded-full bg-white/[0.1]" />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute h-1.5 rounded-full bg-gradient-to-r from-indigo-400 via-violet-400 to-sky-400 shadow-[0_0_12px_rgba(99,102,241,0.55)]"
                  style={{
                    left: `${filters.scoreMin}%`,
                    width: `${Math.max(0, filters.scoreMax - filters.scoreMin)}%`,
                  }}
                />
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={filters.scoreMin}
                  aria-label="Score comercial mínimo"
                  onChange={(e) => handleMinScoreChange(Number(e.target.value))}
                  className={`dual-range-input absolute inset-0 w-full ${filters.scoreMin > 50 ? 'z-20' : 'z-10'}`}
                />
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={filters.scoreMax}
                  aria-label="Score comercial máximo"
                  onChange={(e) => handleMaxScoreChange(Number(e.target.value))}
                  className={`dual-range-input absolute inset-0 w-full ${filters.scoreMin > 50 ? 'z-10' : 'z-20'}`}
                />
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <label htmlFor="score-range-max" className="text-[10px] text-[#6C758F]">
                  Máx
                </label>
                <input
                  id="score-range-max"
                  type="number"
                  min={filters.scoreMin}
                  max={100}
                  step={5}
                  value={filters.scoreMax}
                  onChange={(e) => handleMaxScoreChange(Number(e.target.value))}
                  className="font-mono-tabular w-14 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2 py-1 text-center text-xs text-[#F5F7FF] focus:border-indigo-400/70 focus:outline-none"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Row 2: Website Status Multi-Select Buttons */}
        <div className="space-y-2 border-t border-white/[0.08] pt-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[#9DA6BE]">
              Status do Site (selecione um ou mais)
            </span>
            <button
              type="button"
              aria-pressed={isPainPresetActive}
              onClick={togglePainPreset}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-all duration-150 active:scale-[0.97] whitespace-nowrap ${
                isPainPresetActive
                  ? 'border-indigo-400/60 bg-indigo-500/22 text-indigo-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]'
                  : 'border-white/[0.1] bg-white/[0.03] text-[#9DA6BE] hover:border-white/22 hover:text-white'
              }`}
            >
              <Sparkles className="h-3 w-3 text-indigo-300" aria-hidden="true" />
              Somente com dor digital
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-pressed={filters.siteStatuses.length === 0}
              onClick={() => onChange({ ...filters, siteStatuses: [] })}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-all duration-150 active:scale-[0.97] whitespace-nowrap ${
                filters.siteStatuses.length === 0
                  ? 'border-white/40 bg-white/95 text-[#06080F] shadow-[inset_0_1px_0_#ffffff]'
                  : 'border-white/[0.1] bg-white/[0.03] text-[#9DA6BE] hover:border-white/22 hover:text-white'
              }`}
            >
              Todos
              <span
                className={`font-mono-tabular text-[11px] ${
                  filters.siteStatuses.length === 0 ? 'text-[#06080F]/70' : 'text-[#6C758F]'
                }`}
              >
                {totalCount}
              </span>
            </button>

            {SITE_STATUS_FILTER_OPTIONS.map((opt) => {
              const selected = filters.siteStatuses.includes(opt.key);
              const count = statusCounts[opt.key];
              return (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleStatus(opt.key)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-all duration-150 active:scale-[0.97] whitespace-nowrap ${
                    selected
                      ? `${opt.activeClass} shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]`
                      : 'border-white/[0.09] bg-white/[0.03] text-[#9DA6BE] hover:border-white/22 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${opt.dotClass}`} />
                  <span>{opt.label}</span>
                  <span className="font-mono-tabular text-[11px] opacity-70">{count}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
