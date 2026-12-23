import { useEffect, useState } from 'react';
import { Check, ExternalLink, Globe, MessageSquare, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { GlassSpotlight } from './MotionReveal.tsx';
import {
  formatDigitalStatusLabel,
  resolveCopilotWaLink,
  resolveLeadWebsite,
  type CRMLead,
  type SafeModeStatus,
  type SiteVerifyTarget,
} from '../types.ts';

interface FollowupTabProps {
  dueLeads: CRMLead[];
  totalDueCount: number;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  safeStatus: SafeModeStatus;
  offerPitch: string;
  followupHours: number;
  allowOverrideSafe: boolean;
  allowLandlineWa: boolean;
  onOpenConfig: () => void;
  onRefresh: () => Promise<void>;
  onInspectSite: (target: SiteVerifyTarget) => void;
}

export function FollowupTab({
  dueLeads,
  totalDueCount,
  hasActiveFilters,
  onResetFilters,
  safeStatus,
  offerPitch,
  followupHours,
  allowOverrideSafe,
  allowLandlineWa,
  onOpenConfig,
  onRefresh,
  onInspectSite,
}: FollowupTabProps) {
  const [messages, setMessages] = useState<Record<number, string>>({});
  const [busyLeadId, setBusyLeadId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    for (const lead of dueLeads) {
      if (messages[lead.id] !== undefined) continue;
      if (lead.followup_message) {
        setMessages((prev) => ({ ...prev, [lead.id]: lead.followup_message }));
      } else {
        fetch('/api/copilot/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            leadId: lead.id,
            offerPitch,
            provider: 'spintax',
          }),
        })
          .then((r) => r.json())
          .then((data: { followup_message?: string }) => {
            if (!cancelled && data.followup_message) {
              setMessages((prev) => ({ ...prev, [lead.id]: data.followup_message! }));
            }
          })
          .catch(() => {});
      }
    }
    return () => {
      cancelled = true;
    };
  }, [dueLeads, offerPitch]);

  const canDispatch =
    safeStatus.can_send ||
    (allowOverrideSafe && safeStatus.remaining_today > 0 && safeStatus.cooldown_remaining_sec === 0);

  if (totalDueCount === 0) {
    return (
      <div className="surface-card rounded-2xl p-8 sm:p-10">
        <div className="max-w-xl space-y-4">
          <p className="text-xs font-medium text-emerald-400">Fila de Follow-up</p>
          <h2 className="font-display text-balance text-2xl font-semibold text-white">
            Nenhum lead aguardando retomada agora
          </h2>
          <p className="text-sm leading-relaxed text-[#9499AB]">
            Leads marcados como contatados no Copiloto entram automaticamente nesta fila após o prazo de silêncio
            configurado no Modo Seguro ({followupHours}h).
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={onOpenConfig}
              className="liquid-btn-glass inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-white whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              Ajustar Janela e Prazo
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (dueLeads.length === 0 && hasActiveFilters) {
    return (
      <div className="surface-card flex flex-col items-start justify-between gap-4 rounded-2xl p-8 sm:flex-row sm:items-center">
        <div className="space-y-1.5">
          <h3 className="font-display text-lg font-semibold text-white">
            Nenhum follow-up pendente corresponde aos filtros ativos
          </h3>
          <p className="text-sm text-[#9499AB]">
            Existem <span className="font-mono-tabular text-white">{totalDueCount}</span> lead(s) aguardando retomada,
            ocultos pela faixa de score ou status do site selecionados.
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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">Fila de Follow-up por Silêncio</h2>
          <p className="mt-0.5 text-xs text-[#9499AB]">
            <span className="font-mono-tabular font-semibold text-white">{dueLeads.length}</span> lead(s) sem resposta
            desde o último contato.
          </p>
        </div>
        <div className="font-mono-tabular text-xs text-[#9499AB]">
          Restantes hoje: {safeStatus.remaining_today}/{safeStatus.daily_limit}
        </div>
      </div>

      <div className="space-y-4">
        {dueLeads.map((frow) => {
          const fuText = messages[frow.id] ?? frow.followup_message ?? '';
          const fuResolution = resolveCopilotWaLink(frow, fuText, allowLandlineWa);
          const isBusy = busyLeadId === frow.id;
          const site = resolveLeadWebsite(frow);

          return (
            <GlassSpotlight
              key={frow.id}
              as="article"
              className="surface-card-interactive grid grid-cols-1 gap-5 rounded-2xl p-5 lg:grid-cols-12"
            >
              <div className="flex flex-col justify-between space-y-4 lg:col-span-5">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-display text-base font-semibold text-white">{frow.company_name}</h3>
                    <span className="font-mono-tabular shrink-0 text-xs font-semibold text-indigo-300 whitespace-nowrap">
                      {frow.opportunity_score} pts
                    </span>
                  </div>
                  <div className="text-xs text-[#9499AB]">
                    {frow.city || '-'}{' '}
                    <span aria-hidden="true" className="text-white/20">
                      ·
                    </span>{' '}
                    <span className="text-amber-300">{formatDigitalStatusLabel(frow.digital_status)}</span>
                  </div>
                  {site.url ? (
                    <div className="liquid-well flex items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-xs">
                      <a
                        href={site.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={site.url}
                        className="font-mono-tabular inline-flex min-w-0 items-center gap-1.5 text-indigo-300 hover:text-indigo-200 hover:underline"
                      >
                        <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{site.displayUrl}</span>
                      </a>
                      <button
                        type="button"
                        onClick={() =>
                          onInspectSite({
                            url: site.url!,
                            companyName: frow.company_name,
                            leadId: frow.id,
                            digitalStatus: frow.digital_status,
                          })
                        }
                        className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#F4F5F8]/80 hover:text-indigo-300"
                      >
                        <Globe className="h-3 w-3" aria-hidden="true" />
                        Testar
                      </button>
                    </div>
                  ) : (
                    <div className="text-xs text-[#64697B]">Sem site cadastrado</div>
                  )}
                  <div className="font-mono-tabular text-xs text-[#9499AB]">
                    Último contato: {(frow.last_contacted_at || '-').slice(0, 16)}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={async () => {
                    setBusyLeadId(frow.id);
                    try {
                      await fetch(`/api/crm/leads/${frow.id}/status`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ status: 'em_conversa' }),
                      });
                      await onRefresh();
                    } finally {
                      setBusyLeadId(null);
                    }
                  }}
                  className="liquid-btn-glass inline-flex w-full items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium text-white disabled:opacity-50 whitespace-nowrap"
                >
                  <MessageSquare className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
                  Marcar como Em Conversa
                </button>
              </div>

              <div className="space-y-3 lg:col-span-7">
                <label className="block text-xs font-medium text-[#9499AB]">
                  Segunda mensagem curta sugerida
                </label>
                <textarea
                  rows={3}
                  value={fuText}
                  onChange={(e) => setMessages((prev) => ({ ...prev, [frow.id]: e.target.value }))}
                  className="liquid-well w-full rounded-xl p-3 text-sm leading-relaxed text-[#F4F5F8] focus:outline-none"
                />
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {fuResolution.url && canDispatch ? (
                    <a
                      href={fuResolution.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-400/40 bg-gradient-to-b from-emerald-500/90 to-emerald-600/90 px-3.5 py-2.5 text-xs font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_8px_20px_-6px_rgba(16,185,129,0.5)] transition hover:-translate-y-0.5 hover:from-emerald-400 hover:to-emerald-500 active:scale-[0.98] whitespace-nowrap"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      Enviar Follow-up no WhatsApp
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      title={fuResolution.reason}
                      className="liquid-well cursor-not-allowed rounded-xl px-3.5 py-2.5 text-xs font-medium text-[#64697B]"
                    >
                      {!fuResolution.url ? fuResolution.reason.slice(0, 36) : 'Bloqueado pelo Modo Seguro'}
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={async () => {
                      setBusyLeadId(frow.id);
                      try {
                        await fetch(`/api/crm/leads/${frow.id}/contacted`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            messageText: fuText,
                            providerUsed: 'followup',
                            followupHours,
                            isFollowup: true,
                          }),
                        });
                        await onRefresh();
                      } finally {
                        setBusyLeadId(null);
                      }
                    }}
                    className="liquid-btn-primary inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Registrar Follow-up
                  </button>
                </div>
              </div>
            </GlassSpotlight>
          );
        })}
      </div>
    </div>
  );
}
