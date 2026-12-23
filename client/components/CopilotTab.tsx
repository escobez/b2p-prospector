import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { GlassSpotlight } from './MotionReveal.tsx';
import {
  formatDigitalStatusLabel,
  normalizeSafeHttpUrl,
  resolveCopilotWaLink,
  resolveLeadWebsite,
  type CRMLead,
  type LeadQualificationDecision,
  type SafeModeStatus,
  type SearchIntelResult,
  type SiteVerifyTarget,
} from '../types.ts';

interface CopilotTabProps {
  queue: CRMLead[];
  totalQueueCount: number;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  safeStatus: SafeModeStatus;
  offerPitch: string;
  onOfferPitchChange: (val: string) => void;
  followupHours: number;
  allowLandlineWa: boolean;
  onAllowLandlineWaChange: (val: boolean) => void;
  onOpenConfig: () => void;
  onRefresh: () => Promise<void>;
  onInspectSite: (target: SiteVerifyTarget) => void;
}

export function CopilotTab({
  queue,
  totalQueueCount,
  hasActiveFilters,
  onResetFilters,
  safeStatus,
  offerPitch,
  onOfferPitchChange,
  followupHours,
  allowLandlineWa,
  onAllowLandlineWaChange,
  onOpenConfig,
  onRefresh,
  onInspectSite,
}: CopilotTabProps) {
  const [aiProvider, setAiProvider] = useState<'auto' | 'spintax' | 'ollama' | 'gemini' | 'groq'>('auto');
  const [allowOverrideSafe, setAllowOverrideSafe] = useState(false);
  const [selectedLeadId, setSelectedLeadId] = useState<number | null>(null);
  const [editedMsg, setEditedMsg] = useState('');
  const [providerUsed, setProviderUsed] = useState('spintax');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedSiteUrl, setCopiedSiteUrl] = useState(false);

  const [qualifying, setQualifying] = useState(false);
  const [qualification, setQualification] = useState<LeadQualificationDecision | null>(null);
  const [searchingWeb, setSearchingWeb] = useState(false);
  const [webIntel, setWebIntel] = useState<SearchIntelResult | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const selectedLead = queue.find((l) => l.id === selectedLeadId) || queue[0] || null;

  useEffect(() => {
    setQualification(null);
    setWebIntel(null);
    setAiError(null);
  }, [selectedLead?.id]);

  useEffect(() => {
    if (!selectedLead) return;
    setSelectedLeadId(selectedLead.id);
    if (selectedLead.opening_message) {
      setEditedMsg(selectedLead.opening_message);
      setProviderUsed('salvo');
      return;
    }

    let cancelled = false;
    fetch('/api/copilot/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        leadId: selectedLead.id,
        offerPitch,
        provider: aiProvider,
        saveToLead: false,
      }),
    })
      .then((r) => r.json())
      .then((data: { opening_message?: string; provider_used?: string }) => {
        if (!cancelled && data.opening_message) {
          setEditedMsg(data.opening_message);
          setProviderUsed(data.provider_used || aiProvider);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [selectedLead?.id]);

  const handleRegenerate = async () => {
    if (!selectedLead) return;
    setBusy(true);
    try {
      const resp = await fetch('/api/copilot/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leadId: selectedLead.id,
          offerPitch,
          provider: aiProvider,
          saveToLead: true,
        }),
      });
      const data = (await resp.json()) as { opening_message?: string; provider_used?: string };
      if (data.opening_message) {
        setEditedMsg(data.opening_message);
        setProviderUsed(data.provider_used || aiProvider);
      }
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleDiscard = async () => {
    if (!selectedLead) return;
    setBusy(true);
    try {
      await fetch(`/api/crm/leads/${selectedLead.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'descartado' }),
      });
      setFeedback(`'${selectedLead.company_name}' movido para Descartado.`);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleMarkContacted = async () => {
    if (!selectedLead) return;
    setBusy(true);
    try {
      await fetch(`/api/crm/leads/${selectedLead.id}/contacted`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messageText: editedMsg,
          providerUsed,
          followupHours,
          isFollowup: false,
        }),
      });
      setFeedback(`'${selectedLead.company_name}' movido para Contatado. Follow-up agendado em ${followupHours}h.`);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const pct = Math.min(100, Math.round((safeStatus.sent_today / Math.max(1, safeStatus.daily_limit)) * 100));

  const waResolution = selectedLead
    ? resolveCopilotWaLink(selectedLead, editedMsg, allowLandlineWa)
    : { url: null, reason: '' };

  const selectedSite = selectedLead
    ? resolveLeadWebsite(selectedLead)
    : { url: null, displayUrl: '', kind: 'none' as const };
  const selectedSocialHref = selectedLead
    ? normalizeSafeHttpUrl(selectedLead.social_url || selectedLead.facebook_url, true)
    : null;

  const handleCopySiteUrl = async () => {
    if (!selectedSite.url) return;
    try {
      await navigator.clipboard.writeText(selectedSite.url);
      setCopiedSiteUrl(true);
      setTimeout(() => setCopiedSiteUrl(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleQualifyLead = async () => {
    if (!selectedLead || qualifying) return;
    setQualifying(true);
    setAiError(null);
    try {
      const resp = await fetch('/api/ai/qualify-lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leadId: selectedLead.id,
          offerPitch,
        }),
      });
      const data = (await resp.json()) as { decision?: LeadQualificationDecision; error?: string };
      if (!resp.ok || !data.decision) {
        setAiError(data.error || 'Falha ao qualificar lead com IA.');
        return;
      }
      setQualification(data.decision);
    } catch {
      setAiError('Erro de rede ao qualificar lead.');
    } finally {
      setQualifying(false);
    }
  };

  const handleSearchLeadWeb = async () => {
    if (!selectedLead || searchingWeb) return;
    setSearchingWeb(true);
    setAiError(null);
    try {
      const query = `${selectedLead.company_name} ${selectedLead.city || ''} ${selectedLead.state || ''}`.trim();
      const context = `Categoria: ${selectedLead.category || '-'}; Status digital: ${selectedLead.digital_status}; Site: ${selectedLead.domain || selectedLead.raw_website || 'nenhum'}`;
      const resp = await fetch('/api/ai/search-intel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, context }),
      });
      const data = (await resp.json()) as SearchIntelResult & { error?: string };
      if (!resp.ok) {
        setAiError(data.error || 'Falha ao pesquisar empresa no Google.');
        return;
      }
      setWebIntel(data);
    } catch {
      setAiError('Erro de rede ao pesquisar empresa.');
    } finally {
      setSearchingWeb(false);
    }
  };

  const canDispatch =
    safeStatus.can_send ||
    (allowOverrideSafe && safeStatus.remaining_today > 0 && safeStatus.cooldown_remaining_sec === 0);

  return (
    <div className="space-y-5">
      {/* Safe Mode Status Strip */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <GlassSpotlight className="surface-card-interactive rounded-2xl p-4">
          <div className="text-xs text-[#9499AB]">Envios Hoje (Warm-up)</div>
          <div className="font-mono-tabular mt-1.5 text-xl font-semibold text-white">
            {safeStatus.sent_today} <span className="text-sm font-normal text-[#64697B]">/ {safeStatus.daily_limit}</span>
          </div>
        </GlassSpotlight>
        <GlassSpotlight className="surface-card-interactive rounded-2xl p-4">
          <div className="text-xs text-[#9499AB]">Restante Hoje</div>
          <div className="font-mono-tabular mt-1.5 text-xl font-semibold text-emerald-400">
            {safeStatus.remaining_today}
          </div>
        </GlassSpotlight>
        <GlassSpotlight className="surface-card-interactive rounded-2xl p-4">
          <div className="text-xs text-[#9499AB]">Janela Comercial</div>
          <div className="mt-1.5 text-base font-semibold">
            {safeStatus.in_business_hours ? (
              <span className="text-emerald-400">Aberta</span>
            ) : (
              <span className="text-amber-400">Fora do horário</span>
            )}
          </div>
        </GlassSpotlight>
        <GlassSpotlight className="surface-card-interactive rounded-2xl p-4">
          <div className="text-xs text-[#9499AB]">Intervalo Sugerido</div>
          <div className="font-mono-tabular mt-1.5 text-xl font-semibold text-indigo-400">
            {safeStatus.recommended_next_delay_sec}s
          </div>
        </GlassSpotlight>
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
        <div
          className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-violet-400 to-sky-400 shadow-[0_0_12px_rgba(99,102,241,0.5)] transition-all duration-500 ease-out"
          style={{ width: `${pct}%` }}
        />
      </div>

      {safeStatus.warnings.map((w, i) => (
        <div
          key={i}
          className="animate-panel-in rounded-xl border border-amber-400/30 bg-amber-950/30 px-4 py-2.5 text-xs text-amber-200 backdrop-blur-md"
        >
          <strong>Modo Seguro:</strong> {w}
        </div>
      ))}

      {feedback && (
        <div className="animate-panel-in rounded-xl border border-emerald-400/30 bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-200 backdrop-blur-md">
          {feedback}
        </div>
      )}

      {/* Offer & Provider Controls */}
      <div className="surface-card grid grid-cols-1 gap-4 rounded-2xl p-5 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <label className="mb-1.5 block text-xs font-medium text-[#9499AB]">
            Sua Oferta / Pitch (usado nas mensagens)
          </label>
          <input
            type="text"
            value={offerPitch}
            onChange={(e) => onOfferPitchChange(e.target.value)}
            className="liquid-well w-full rounded-xl px-3.5 py-2 text-sm text-[#F4F5F8] focus:outline-none"
          />
        </div>
        <div className="lg:col-span-3">
          <label className="mb-1.5 block text-xs font-medium text-[#9499AB]">Motor de Mensagens</label>
          <select
            value={aiProvider}
            onChange={(e) => setAiProvider(e.target.value as typeof aiProvider)}
            className="liquid-well w-full rounded-xl px-3 py-2 text-sm text-[#F4F5F8] focus:outline-none"
          >
            <option value="auto" className="bg-[#0B0F1A]">Auto (API / Ollama / Spintax)</option>
            <option value="spintax" className="bg-[#0B0F1A]">Spintax Local (Instantâneo)</option>
            <option value="ollama" className="bg-[#0B0F1A]">Ollama Local</option>
            <option value="gemini" className="bg-[#0B0F1A]">Gemini Flash</option>
            <option value="groq" className="bg-[#0B0F1A]">Groq</option>
          </select>
        </div>
        <div className="flex flex-col justify-center gap-2.5 lg:col-span-3">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-[#F4F5F8]">
            <input
              type="checkbox"
              checked={allowOverrideSafe}
              onChange={(e) => setAllowOverrideSafe(e.target.checked)}
              className="h-4 w-4 accent-indigo-500"
            />
            Ignorar trava de horário
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-[#F4F5F8]">
            <input
              type="checkbox"
              checked={allowLandlineWa}
              onChange={(e) => onAllowLandlineWaChange(e.target.checked)}
              className="h-4 w-4 accent-indigo-500"
            />
            Permitir fixo (WhatsApp Business)
          </label>
        </div>
      </div>

      {!selectedLead ? (
        totalQueueCount > 0 && hasActiveFilters ? (
          <div className="surface-card flex flex-col items-start justify-between gap-4 rounded-2xl p-8 sm:flex-row sm:items-center">
            <div className="space-y-1.5">
              <h3 className="font-display text-lg font-semibold text-white">
                Nenhum lead da fila corresponde aos filtros ativos
              </h3>
              <p className="text-sm text-[#9499AB]">
                Há <span className="font-mono-tabular text-white">{totalQueueCount}</span> lead(s) pronto(s) para envio
                na fila, ocultos pela seleção atual de status do site ou faixa de score.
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
        ) : (
          <div className="surface-card flex flex-col items-start justify-between gap-4 rounded-2xl p-8 sm:flex-row sm:items-center sm:p-10">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-indigo-400">Copiloto WhatsApp</p>
              <h3 className="font-display text-xl font-semibold text-white">Fila de envio vazia</h3>
              <p className="text-sm text-[#9499AB]">
                Nenhum lead está no estágio Pronto para envio. Execute uma extração ou envie leads ao Mini-CRM.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenConfig}
              className="liquid-btn-light inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              Configurar Extração
            </button>
          </div>
        )
      ) : (
        <div className="space-y-5">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#9499AB]">
              Próximo Lead na Fila Prioritária ({queue.length} visível(is))
            </label>
            <select
              value={selectedLead.id}
              onChange={(e) => setSelectedLeadId(Number(e.target.value))}
              className="liquid-well w-full rounded-xl px-3.5 py-2.5 text-sm text-[#F4F5F8] focus:outline-none"
            >
              {queue.map((item) => (
                <option key={item.id} value={item.id} className="bg-[#0B0F1A]">
                  [{item.opportunity_score} pts] {item.company_name} — {item.city || 'Sem cidade'} (
                  {formatDigitalStatusLabel(item.digital_status)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Lead Diagnostic Panel */}
            <div className="space-y-3 lg:col-span-5">
              <div className="surface-card space-y-4 rounded-2xl p-5">
                <div>
                  <h4 className="font-display text-lg font-semibold text-white">{selectedLead.company_name}</h4>
                  <p className="mt-1 text-xs text-[#9499AB]">
                    {selectedLead.city || '-'} / {selectedLead.state || '-'}{' '}
                    <span aria-hidden="true" className="mx-1 text-white/20">
                      ·
                    </span>{' '}
                    {selectedLead.category || 'Negócio local'}
                  </p>
                </div>

                {(selectedLead.contact_name || selectedLead.full_address) && (
                  <div className="space-y-1 border-t border-white/[0.07] pt-3 text-xs text-[#9499AB]">
                    {selectedLead.contact_name && (
                      <div>
                        <span className="text-[#F4F5F8]">Contato/Sócio:</span> {selectedLead.contact_name}
                      </div>
                    )}
                    {selectedLead.full_address && (
                      <div>
                        <span className="text-[#F4F5F8]">Endereço:</span> {selectedLead.full_address}
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-1.5 border-t border-white/[0.07] pt-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#9499AB]">Score de Oportunidade</span>
                    <span className="font-mono-tabular font-semibold text-indigo-400">
                      {selectedLead.opportunity_score} / 100
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9499AB]">Status Digital</span>
                    <span className="font-mono-tabular text-amber-300">
                      {formatDigitalStatusLabel(selectedLead.digital_status)}
                    </span>
                  </div>
                  <div className="pt-1 text-[#9499AB]">
                    <span className="text-[#F4F5F8]">Gancho:</span> {selectedLead.commercial_diagnosis || '-'}
                  </div>
                  {selectedLead.site_details && (
                    <div className="text-[#9499AB]">
                      <span className="text-[#F4F5F8]">Detalhe Web:</span> {selectedLead.site_details}
                    </div>
                  )}
                </div>

                {/* Clickable Website & Live Verification Box */}
                <div className="space-y-2.5 border-t border-white/[0.07] pt-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-white">Site do Cliente</span>
                    {selectedSite.url && (
                      <span
                        className={`text-[11px] ${
                          selectedSite.kind === 'social'
                            ? 'text-indigo-300'
                            : selectedLead.has_ssl
                              ? 'text-emerald-400'
                              : 'text-amber-300'
                        }`}
                      >
                        {selectedSite.kind === 'social'
                          ? 'Rede/Agregador'
                          : selectedLead.has_ssl
                            ? 'HTTPS / SSL'
                            : 'Sem SSL / HTTP'}
                      </span>
                    )}
                  </div>

                  {selectedSite.url ? (
                    <div className="liquid-well space-y-2 rounded-xl p-3">
                      <a
                        href={selectedSite.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={selectedSite.url}
                        className="font-mono-tabular flex items-center gap-1.5 text-xs text-indigo-300 underline decoration-indigo-400/35 underline-offset-2 hover:text-indigo-200"
                      >
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{selectedSite.displayUrl}</span>
                      </a>
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={selectedSite.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="liquid-btn-glass inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-[#F4F5F8]"
                        >
                          <ExternalLink className="h-3 w-3 text-indigo-400" aria-hidden="true" />
                          Abrir Site
                        </a>
                        <button
                          type="button"
                          onClick={() => void handleCopySiteUrl()}
                          className="liquid-btn-glass inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-[#F4F5F8]"
                        >
                          {copiedSiteUrl ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                              Copiado
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3 text-[#9499AB]" aria-hidden="true" />
                              Copiar
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onInspectSite({
                              url: selectedSite.url!,
                              companyName: selectedLead.company_name,
                              leadId: selectedLead.id,
                              digitalStatus: selectedLead.digital_status,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-400/40 bg-indigo-500/20 px-2.5 py-1 text-[11px] font-medium text-indigo-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] transition hover:bg-indigo-500/30 active:scale-[0.97]"
                        >
                          <Globe className="h-3 w-3" aria-hidden="true" />
                          Testar Site Agora
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="liquid-well flex items-center justify-between gap-2 rounded-xl px-3 py-2.5">
                      <span className="text-[#9499AB]">Sem site cadastrado</span>
                      <button
                        type="button"
                        onClick={() =>
                          onInspectSite({
                            url: '',
                            companyName: selectedLead.company_name,
                            leadId: selectedLead.id,
                            digitalStatus: selectedLead.digital_status,
                          })
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-300 hover:text-indigo-200"
                      >
                        <Globe className="h-3 w-3" aria-hidden="true" />
                        Testar URL
                      </button>
                    </div>
                  )}

                  <div>
                    <span className="text-[#9499AB]">Telefone:</span>{' '}
                    <span className="font-mono-tabular text-[#F4F5F8]">{selectedLead.phone || '-'}</span>{' '}
                    <span className="text-[#64697B]">({selectedLead.phone_type})</span>
                  </div>
                  <div className="truncate">
                    <span className="text-[#9499AB]">Social:</span>{' '}
                    {selectedSocialHref ? (
                      <a
                        href={selectedSocialHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-indigo-300 hover:text-indigo-200 hover:underline"
                      >
                        {selectedLead.social_url || selectedLead.facebook_url}
                      </a>
                    ) : (
                      <span className="text-[#64697B]">-</span>
                    )}
                  </div>
                </div>

                {/* Inline AI Qualification & Web Research */}
                <div className="space-y-2.5 border-t border-white/[0.07] pt-3 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={qualifying}
                      onClick={() => void handleQualifyLead()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/20 px-2.5 py-2 text-[11px] font-medium text-indigo-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] transition hover:bg-indigo-500/30 active:scale-[0.98] disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {qualifying ? 'Qualificando...' : 'Qualificar (IA)'}
                    </button>
                    <button
                      type="button"
                      disabled={searchingWeb}
                      onClick={() => void handleSearchLeadWeb()}
                      className="liquid-btn-glass inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-[11px] font-medium text-[#F4F5F8] disabled:opacity-50"
                    >
                      <Search className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                      {searchingWeb ? 'Pesquisando...' : 'Dossiê Google'}
                    </button>
                  </div>

                  {aiError && (
                    <div className="animate-panel-in rounded-xl border border-rose-400/35 bg-rose-950/35 px-2.5 py-2 text-[11px] text-rose-200 backdrop-blur-md">
                      {aiError}
                    </div>
                  )}

                  {qualification && (
                    <div className="liquid-well animate-panel-in space-y-1.5 rounded-xl border-indigo-400/30 p-3 text-[11px]">
                      <div className="flex items-center justify-between">
                        <span className="text-[#9499AB]">Vale abordar agora?</span>
                        <span
                          className={`font-mono-tabular font-semibold ${
                            qualification.ready_to_prospect.recommended ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {qualification.ready_to_prospect.recommended ? 'Sim' : 'Revisar'} (
                          {qualification.ready_to_prospect.yes_probability}%)
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#9499AB]">Urgência Comercial</span>
                        <span className="font-mono-tabular font-semibold text-indigo-300">
                          {qualification.commercial_urgency.normalized_pct}%
                        </span>
                      </div>
                      <div className="pt-0.5 text-[#9499AB]">
                        <span className="text-white">Melhor ângulo:</span> {qualification.best_angle.angle_label}
                      </div>
                    </div>
                  )}

                  {webIntel && (
                    <div className="liquid-well animate-panel-in space-y-2 rounded-xl p-3 text-[11px]">
                      <div className="font-medium text-emerald-300">Inteligência Web (Google Search)</div>
                      <div className="max-h-40 overflow-y-auto whitespace-pre-wrap leading-relaxed text-[#E4E6EE]">
                        {webIntel.summary_markdown}
                      </div>
                      {webIntel.web_sources.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 border-t border-white/[0.07] pt-2">
                          {webIntel.web_sources.slice(0, 4).map((src, idx) => {
                            const href = normalizeSafeHttpUrl(src.uri, true);
                            if (!href) return null;
                            return (
                              <a
                                key={idx}
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex max-w-[160px] items-center gap-1 rounded-md border border-white/[0.1] bg-white/[0.06] px-2 py-0.5 text-[10px] text-indigo-200 transition hover:bg-white/[0.12] hover:underline"
                              >
                                <ExternalLink className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                <span className="truncate">{src.title}</span>
                              </a>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={handleDiscard}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-rose-400/30 bg-rose-950/30 px-4 py-2.5 text-xs font-medium text-rose-200 backdrop-blur-md transition hover:border-rose-400/50 hover:bg-rose-950/50 active:scale-[0.98] disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Descartar Lead
              </button>
            </div>

            {/* Message Composer */}
            <div className="surface-card space-y-3.5 rounded-2xl p-5 lg:col-span-7">
              <div className="flex items-center justify-between">
                <h4 className="font-display text-base font-semibold text-white">Mensagem de Primeiro Contato</h4>
                <span className="font-mono-tabular text-xs text-[#9499AB]">provedor: {providerUsed}</span>
              </div>

              <textarea
                rows={8}
                value={editedMsg}
                onChange={(e) => setEditedMsg(e.target.value)}
                className="liquid-well w-full rounded-xl p-4 text-sm leading-relaxed text-[#F4F5F8] focus:outline-none"
              />

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRegenerate}
                  className="liquid-btn-glass inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-medium text-[#F4F5F8] disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Gerar Variação
                </button>

                {waResolution.url && canDispatch ? (
                  <a
                    href={waResolution.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-400/40 bg-gradient-to-b from-emerald-500/90 to-emerald-600/90 px-3 py-2.5 text-xs font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_8px_20px_-6px_rgba(16,185,129,0.5)] transition hover:-translate-y-0.5 hover:from-emerald-400 hover:to-emerald-500 active:scale-[0.98] whitespace-nowrap"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    {waResolution.reason === 'landline_override' ? 'WhatsApp (Fixo)' : 'Abrir no WhatsApp'}
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    title={waResolution.reason}
                    className="liquid-well cursor-not-allowed truncate rounded-xl px-3 py-2.5 text-xs font-medium text-[#64697B]"
                  >
                    {!waResolution.url ? waResolution.reason : 'Bloqueado (Modo Seguro)'}
                  </button>
                )}

                <button
                  type="button"
                  disabled={busy}
                  onClick={handleMarkContacted}
                  className="liquid-btn-primary inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Marcar Contatado
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
