import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Globe,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import {
  formatDigitalStatusLabel,
  normalizeSafeHttpUrl,
  type SiteAuditResult,
  type SiteVerifyTarget,
} from '../types.ts';

interface SiteVerifierModalProps {
  open: boolean;
  target: SiteVerifyTarget | null;
  onClose: () => void;
  onAuditCompleted?: (audit: SiteAuditResult, target: SiteVerifyTarget | null) => void;
  onCrmUpdated?: () => Promise<void>;
}

function getStatusBannerStyle(status: SiteAuditResult['digital_status']) {
  switch (status) {
    case 'site_ok':
      return {
        border: 'border-emerald-500/35 bg-emerald-950/25 text-emerald-200',
        Icon: CheckCircle2,
        iconColor: 'text-emerald-400',
      };
    case 'site_fora_do_ar':
      return {
        border: 'border-rose-500/35 bg-rose-950/25 text-rose-200',
        Icon: XCircle,
        iconColor: 'text-rose-400',
      };
    case 'site_sem_ssl':
    case 'site_desatualizado':
    case 'site_irrelevante':
      return {
        border: 'border-amber-500/35 bg-amber-950/25 text-amber-200',
        Icon: AlertTriangle,
        iconColor: 'text-amber-400',
      };
    case 'apenas_agregador':
      return {
        border: 'border-indigo-500/35 bg-indigo-950/25 text-indigo-200',
        Icon: Globe,
        iconColor: 'text-indigo-400',
      };
    default:
      return {
        border: 'border-white/15 bg-white/[0.06] text-[#9499AB]',
        Icon: Globe,
        iconColor: 'text-[#9499AB]',
      };
  }
}

export function SiteVerifierModal({
  open,
  target,
  onClose,
  onAuditCompleted,
  onCrmUpdated,
}: SiteVerifierModalProps) {
  const [urlInput, setUrlInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [savingCrm, setSavingCrm] = useState(false);
  const [crmSavedMsg, setCrmSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [audit, setAudit] = useState<SiteAuditResult | null>(null);
  const [copied, setCopied] = useState(false);

  const runVerification = useCallback(
    async (rawUrl: string, updateCrm = false) => {
      if (updateCrm) {
        setSavingCrm(true);
      } else {
        setLoading(true);
      }
      setErrorMsg(null);
      setCrmSavedMsg(null);

      try {
        const resp = await fetch('/api/site/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: rawUrl.trim(),
            leadId: target?.leadId,
            updateCrm,
          }),
        });
        const data = (await resp.json()) as { audit?: SiteAuditResult; error?: string; updatedLead?: unknown };
        if (!resp.ok || !data.audit) {
          setErrorMsg(data.error || 'Não foi possível verificar esta URL.');
          return;
        }
        setAudit(data.audit);
        onAuditCompleted?.(data.audit, target);
        if (updateCrm && data.updatedLead) {
          setCrmSavedMsg('Diagnóstico atualizado no Mini-CRM com sucesso.');
          await onCrmUpdated?.();
        }
      } catch {
        setErrorMsg('Erro de rede ao tentar verificar o site.');
      } finally {
        setLoading(false);
        setSavingCrm(false);
      }
    },
    [target, onAuditCompleted, onCrmUpdated],
  );

  useEffect(() => {
    if (!open) return;
    const initialUrl = target?.url || '';
    setUrlInput(initialUrl);
    setAudit(null);
    setErrorMsg(null);
    setCrmSavedMsg(null);
    setCopied(false);

    if (initialUrl.trim()) {
      void runVerification(initialUrl, false);
    }
  }, [open, target?.url, target?.leadId, target?.companyName, runVerification]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const clickableUrl = normalizeSafeHttpUrl(audit?.final_url || urlInput, audit ? audit.https_supported : true);
  const hostForExternalTools = (() => {
    if (!clickableUrl) return '';
    try {
      return new URL(clickableUrl).hostname;
    } catch {
      return '';
    }
  })();

  const handleCopyUrl = async () => {
    const textToCopy = clickableUrl || urlInput.trim();
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const banner = audit ? getStatusBannerStyle(audit.digital_status) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Verificador Real de Website"
    >
      <div
        className="animate-backdrop-in fixed inset-0 bg-black/65 backdrop-blur-md"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="liquid-glass-sheet animate-modal-in relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/[0.14] text-[#F4F5F8]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] px-6 py-4">
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold text-white">Verificador Real de Website</h2>
            <p className="mt-0.5 truncate text-xs text-[#9499AB]">
              {target?.companyName
                ? `Cliente: ${target.companyName}`
                : 'Teste em tempo real se o site existe, abre em HTTPS/HTTP ou está desatualizado'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar verificador"
            className="liquid-btn-glass inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#9499AB] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* URL Input & Direct Click Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runVerification(urlInput, false);
            }}
            className="space-y-3"
          >
            <label htmlFor="site-verifier-url" className="block text-xs font-medium text-[#9499AB]">
              URL do Site do Cliente
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="site-verifier-url"
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://exemplo.com.br (ou deixe vazio para sem site)"
                className="liquid-well font-mono-tabular flex-1 rounded-xl px-3.5 py-2.5 text-xs text-[#F4F5F8] placeholder-[#64697B] focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading}
                className="liquid-btn-primary inline-flex shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                {loading ? 'Testando...' : 'Testar Agora'}
              </button>
            </div>

            {clickableUrl && (
              <div className="liquid-well flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5">
                <a
                  href={clickableUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono-tabular inline-flex min-w-0 items-center gap-1.5 text-xs text-indigo-300 underline decoration-indigo-400/35 underline-offset-2 transition hover:text-indigo-200"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{clickableUrl}</span>
                </a>
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="liquid-btn-glass inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium text-white whitespace-nowrap"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3 text-[#9499AB]" aria-hidden="true" />
                      Copiar URL
                    </>
                  )}
                </button>
              </div>
            )}
          </form>

          {errorMsg && (
            <div className="animate-panel-in rounded-xl border border-rose-400/35 bg-rose-950/35 px-4 py-3 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {loading && !audit && (
            <div className="liquid-well space-y-3 rounded-xl p-5">
              <div className="flex items-center gap-2.5 text-xs text-[#9499AB]">
                <RefreshCw className="h-4 w-4 animate-spin text-indigo-400" aria-hidden="true" />
                Verificando DNS, certificado HTTPS/SSL, resposta HTTP e sinais de atualização do HTML...
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-16 animate-pulse rounded-lg bg-white/[0.06]" />
                ))}
              </div>
            </div>
          )}

          {audit && banner && (
            <div className="animate-panel-in space-y-4">
              {/* Verdict Banner */}
              <div className={`flex items-start gap-3 rounded-xl border p-4 ${banner.border}`}>
                <banner.Icon className={`mt-0.5 h-5 w-5 shrink-0 ${banner.iconColor}`} aria-hidden="true" />
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-white">
                      {formatDigitalStatusLabel(audit.digital_status)}
                    </span>
                    {audit.http_status !== null && (
                      <span className="font-mono-tabular text-[11px] opacity-85">
                        · HTTP {audit.http_status}
                      </span>
                    )}
                    {audit.response_time_ms > 0 && (
                      <span className="font-mono-tabular text-[11px] opacity-80">
                        · {audit.response_time_ms}ms
                      </span>
                    )}
                  </div>
                  <p className="text-xs leading-relaxed">{audit.summary}</p>
                </div>
              </div>

              {/* Technical Indicators Grid */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="liquid-well rounded-xl p-3">
                  <div className="text-[11px] text-[#9499AB]">Acessibilidade</div>
                  <div
                    className={`mt-1 text-xs font-semibold ${
                      audit.is_reachable ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {audit.digital_status === 'sem_site'
                      ? 'Sem site'
                      : audit.is_reachable
                        ? 'Online'
                        : 'Inacessível'}
                  </div>
                </div>

                <div className="liquid-well rounded-xl p-3">
                  <div className="text-[11px] text-[#9499AB]">HTTPS / SSL</div>
                  <div className="mt-1 flex items-center gap-1 text-xs font-semibold">
                    {audit.https_supported ? (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                        <span className="text-emerald-400">HTTPS Ativo</span>
                      </>
                    ) : audit.http_only ? (
                      <>
                        <ShieldAlert className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                        <span className="text-amber-300">Apenas HTTP</span>
                      </>
                    ) : (
                      <span className="text-[#9499AB]">Indisponível</span>
                    )}
                  </div>
                </div>

                <div className="liquid-well rounded-xl p-3">
                  <div className="text-[11px] text-[#9499AB]">Mobile / Responsivo</div>
                  <div
                    className={`mt-1 text-xs font-semibold ${
                      !audit.is_reachable
                        ? 'text-[#9499AB]'
                        : audit.has_mobile_viewport
                          ? 'text-emerald-400'
                          : 'text-amber-300'
                    }`}
                  >
                    {!audit.is_reachable
                      ? '-'
                      : audit.has_mobile_viewport
                        ? 'Com Viewport'
                        : 'Sem Viewport'}
                  </div>
                </div>

                <div className="liquid-well rounded-xl p-3">
                  <div className="text-[11px] text-[#9499AB]">Atualização</div>
                  <div
                    className={`mt-1 flex items-center gap-1 text-xs font-semibold ${
                      !audit.is_reachable
                        ? 'text-[#9499AB]'
                        : audit.is_outdated
                          ? 'text-amber-300'
                          : 'text-emerald-400'
                    }`}
                  >
                    {!audit.is_reachable ? (
                      '-'
                    ) : audit.is_outdated ? (
                      <>
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        Desatualizado
                      </>
                    ) : (
                      'Atualizado'
                    )}
                  </div>
                </div>
              </div>

              {/* Details & Outdated Signals */}
              <div className="liquid-well space-y-2.5 rounded-xl p-4 text-xs">
                {audit.page_title && (
                  <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-2">
                    <span className="shrink-0 text-[#9499AB]">Título da página:</span>
                    <span className="text-[#F4F5F8]">{audit.page_title}</span>
                  </div>
                )}

                {audit.final_url && normalizeSafeHttpUrl(audit.final_url, audit.https_supported) && (
                  <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-2">
                    <span className="shrink-0 text-[#9499AB]">
                      URL final{audit.redirect_count > 0 ? ` (${audit.redirect_count} redirec.)` : ''}:
                    </span>
                    <a
                      href={normalizeSafeHttpUrl(audit.final_url, audit.https_supported)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono-tabular truncate text-indigo-300 hover:text-indigo-200 hover:underline"
                    >
                      {audit.final_url}
                    </a>
                  </div>
                )}

                {audit.copyright_year !== null && (
                  <div className="flex gap-2">
                    <span className="text-[#9499AB]">Ano no Copyright:</span>
                    <span className="font-mono-tabular text-[#F4F5F8]">{audit.copyright_year}</span>
                  </div>
                )}

                {audit.last_modified && (
                  <div className="flex gap-2">
                    <span className="text-[#9499AB]">Last-Modified:</span>
                    <span className="font-mono-tabular text-[#F4F5F8]">{audit.last_modified}</span>
                  </div>
                )}

                {audit.site_details && (
                  <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-2">
                    <span className="shrink-0 text-[#9499AB]">Detalhe técnico:</span>
                    <span className="text-[#F4F5F8]">{audit.site_details}</span>
                  </div>
                )}

                {audit.error_detail && (
                  <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-2">
                    <span className="shrink-0 text-rose-300">Erro detectado:</span>
                    <span className="text-rose-200">{audit.error_detail}</span>
                  </div>
                )}

                {audit.outdated_signals.length > 0 && (
                  <div className="border-t border-white/[0.07] pt-2.5">
                    <div className="mb-1.5 font-medium text-amber-300">Sinais de desatualização detectados:</div>
                    <ul className="list-disc space-y-1 pl-4 text-[#9499AB]">
                      {audit.outdated_signals.map((sig, idx) => (
                        <li key={idx}>{sig}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {crmSavedMsg && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 px-3.5 py-2 text-xs text-emerald-300">
                  {crmSavedMsg}
                </div>
              )}
            </div>
          )}

          {/* External Verification Tools */}
          {clickableUrl && hostForExternalTools && (
            <div className="space-y-2 border-t border-white/[0.07] pt-4">
              <div className="text-xs font-medium text-[#9499AB]">Testar manualmente ou em ferramentas externas</div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={clickableUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="liquid-btn-glass inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-white"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
                  Abrir Site
                </a>
                <a
                  href={`https://pagespeed.web.dev/analysis?url=${encodeURIComponent(clickableUrl)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="liquid-btn-glass inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-white"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  Google PageSpeed
                </a>
                <a
                  href={`https://www.ssllabs.com/ssltest/analyze.html?d=${encodeURIComponent(hostForExternalTools)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="liquid-btn-glass inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-white"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  SSL Labs
                </a>
                <a
                  href={`https://web.archive.org/web/*/${encodeURIComponent(clickableUrl)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="liquid-btn-glass inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-white"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                  Wayback Machine
                </a>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] bg-[#080B14]/70 px-6 py-3.5 backdrop-blur-xl">
          {target?.leadId && audit ? (
            <button
              type="button"
              disabled={savingCrm}
              onClick={() => void runVerification(urlInput, true)}
              className="liquid-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {savingCrm ? 'Salvando no CRM...' : 'Atualizar Diagnóstico no CRM'}
            </button>
          ) : (
            <span className="text-[11px] text-[#64697B]">
              Verificação ao vivo via servidor (DNS, SSL/HTTPS, HTTP e HTML)
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="liquid-btn-glass rounded-xl px-4 py-2 text-xs font-medium text-white"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
