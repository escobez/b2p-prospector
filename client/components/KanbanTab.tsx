import { useState } from 'react';
import { ExternalLink, Globe, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { GlassSpotlight } from './MotionReveal.tsx';
import {
  formatDigitalStatusLabel,
  resolveLeadWebsite,
  type CRMLead,
  type CRMStatus,
  type SiteVerifyTarget,
} from '../types.ts';

interface KanbanTabProps {
  leads: CRMLead[];
  totalLeadsCount: number;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  statuses: CRMStatus[];
  statusLabels: Record<CRMStatus, string>;
  onOpenConfig: () => void;
  onRefresh: () => Promise<void>;
  onInspectSite: (target: SiteVerifyTarget) => void;
}

const COLUMN_ACCENT_DOT: Record<CRMStatus, string> = {
  pronto: 'bg-indigo-400',
  contatado: 'bg-sky-400',
  em_conversa: 'bg-amber-400',
  convertido: 'bg-emerald-400',
  descartado: 'bg-[#64697B]',
};

export function KanbanTab({
  leads,
  totalLeadsCount,
  hasActiveFilters,
  onResetFilters,
  statuses,
  statusLabels,
  onOpenConfig,
  onRefresh,
  onInspectSite,
}: KanbanTabProps) {
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  const handleStatusChange = async (leadId: number, newStatus: CRMStatus) => {
    setUpdatingId(leadId);
    try {
      await fetch(`/api/crm/leads/${leadId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      await onRefresh();
    } finally {
      setUpdatingId(null);
    }
  };

  if (totalLeadsCount === 0) {
    return (
      <div className="surface-card rounded-2xl p-8 sm:p-10">
        <div className="max-w-xl space-y-4">
          <p className="text-xs font-medium text-indigo-400">Mini-CRM</p>
          <h2 className="font-display text-balance text-2xl font-semibold text-white">
            Nenhum lead salvo no funil Kanban ainda
          </h2>
          <p className="text-sm leading-relaxed text-[#9499AB]">
            Execute uma extração com salvamento automático ativado ou importe uma planilha existente para organizar
            contatos nos cinco estágios do pipeline.
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={onOpenConfig}
              className="liquid-btn-light inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              Configurar Extração
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (leads.length === 0 && hasActiveFilters) {
    return (
      <div className="surface-card flex flex-col items-start justify-between gap-4 rounded-2xl p-8 sm:flex-row sm:items-center">
        <div className="space-y-1.5">
          <h3 className="font-display text-lg font-semibold text-white">
            Nenhum card do Mini-CRM corresponde aos filtros ativos
          </h3>
          <p className="text-sm text-[#9499AB]">
            Seu pipeline possui <span className="font-mono-tabular text-white">{totalLeadsCount}</span> lead(s) salvo(s),
            mas nenhum se encaixa na combinação atual de status do site e score comercial.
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9499AB]">
        <span>Pipeline comercial sincronizado com os filtros globais</span>
        <span className="font-mono-tabular">
          <span className="font-semibold text-white">{leads.length}</span> de {totalLeadsCount} lead(s)
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {statuses.map((statusKey) => {
          const colLeads = leads.filter((l) => l.status === statusKey);
          return (
            <section
              key={statusKey}
              className="surface-card flex flex-col rounded-2xl p-3.5"
            >
              <header className="mb-3 flex items-center justify-between border-b border-white/[0.07] pb-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 shrink-0 rounded-full ${COLUMN_ACCENT_DOT[statusKey]}`}
                  />
                  <h3 className="truncate text-xs font-semibold text-white">{statusLabels[statusKey]}</h3>
                </div>
                <span className="font-mono-tabular shrink-0 text-xs text-[#9499AB] whitespace-nowrap">
                  {colLeads.length}
                </span>
              </header>

              <div className="space-y-2.5">
                {colLeads.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#64697B]">Sem leads neste estágio</p>
                ) : (
                  colLeads.slice(0, 20).map((card) => {
                    const site = resolveLeadWebsite(card);
                    return (
                      <GlassSpotlight
                        key={card.id}
                        as="article"
                        className="surface-card-interactive space-y-2.5 rounded-xl p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-sm font-medium leading-snug text-[#F4F5F8]">{card.company_name}</h4>
                          <span className="font-mono-tabular shrink-0 text-xs font-semibold text-indigo-300 whitespace-nowrap">
                            {card.opportunity_score} pts
                          </span>
                        </div>

                        <div className="text-xs text-[#9499AB]">
                          {card.city || '-'}
                          {card.digital_status ? (
                            <>
                              {' '}
                              <span aria-hidden="true" className="text-white/20">
                                ·
                              </span>{' '}
                              <span
                                className={
                                  card.digital_status === 'site_ok'
                                    ? 'text-emerald-400'
                                    : card.digital_status === 'site_fora_do_ar'
                                      ? 'text-rose-400'
                                      : 'text-amber-300'
                                }
                              >
                                {formatDigitalStatusLabel(card.digital_status)}
                              </span>
                            </>
                          ) : null}
                        </div>

                        {site.url ? (
                          <div className="liquid-well flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[11px]">
                            <a
                              href={site.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={site.url}
                              className="font-mono-tabular inline-flex min-w-0 items-center gap-1 text-indigo-300 hover:text-indigo-200 hover:underline"
                            >
                              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span className="truncate">{site.displayUrl}</span>
                            </a>
                            <button
                              type="button"
                              onClick={() =>
                                onInspectSite({
                                  url: site.url!,
                                  companyName: card.company_name,
                                  leadId: card.id,
                                  digitalStatus: card.digital_status,
                                })
                              }
                              className="inline-flex shrink-0 items-center gap-1 text-[#F4F5F8]/80 hover:text-indigo-300"
                            >
                              <Globe className="h-3 w-3" aria-hidden="true" />
                              Testar
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between text-[11px] text-[#64697B]">
                            <span>Sem site</span>
                            <button
                              type="button"
                              onClick={() =>
                                onInspectSite({
                                  url: '',
                                  companyName: card.company_name,
                                  leadId: card.id,
                                  digitalStatus: card.digital_status,
                                })
                              }
                              className="text-indigo-400 hover:text-indigo-300"
                            >
                              Testar URL
                            </button>
                          </div>
                        )}

                        {card.last_contacted_at && (
                          <div className="font-mono-tabular text-[11px] text-[#9499AB]">
                            Último contato: {card.last_contacted_at.slice(0, 16)}
                          </div>
                        )}

                        <select
                          value={statusKey}
                          disabled={updatingId === card.id}
                          aria-label={`Mover estágio de ${card.company_name}`}
                          onChange={(e) => handleStatusChange(card.id, e.target.value as CRMStatus)}
                          className="liquid-well w-full rounded-lg px-2.5 py-1.5 text-xs text-[#F4F5F8] focus:outline-none disabled:opacity-50"
                        >
                          {statuses.map((s) => (
                            <option key={s} value={s} className="bg-[#0B0F1A]">
                              {statusLabels[s]}
                            </option>
                          ))}
                        </select>
                      </GlassSpotlight>
                    );
                  })
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
