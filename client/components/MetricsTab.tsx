import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import { GlassSpotlight } from './MotionReveal.tsx';
import type { NicheMetricRow } from '../types.ts';

interface MetricsTabProps {
  metrics: NicheMetricRow[];
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  onOpenConfig: () => void;
}

export function MetricsTab({ metrics, hasActiveFilters, onResetFilters, onOpenConfig }: MetricsTabProps) {
  if (metrics.length === 0) {
    if (hasActiveFilters) {
      return (
        <div className="surface-card flex flex-col items-start justify-between gap-4 rounded-2xl p-8 sm:flex-row sm:items-center">
          <div className="space-y-1.5">
            <h2 className="font-display text-lg font-semibold text-white">
              Nenhum segmento corresponde aos filtros ativos
            </h2>
            <p className="text-sm text-[#9499AB]">
              Limpe os filtros globais de status do site ou faixa de score para visualizar todas as métricas por nicho.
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
      <div className="surface-card rounded-2xl p-8 sm:p-10">
        <div className="max-w-xl space-y-4">
          <p className="text-xs font-medium text-indigo-400">Métricas por Nicho</p>
          <h2 className="font-display text-balance text-2xl font-semibold text-white">
            Sem dados no Mini-CRM para consolidar taxas de conversão
          </h2>
          <p className="text-sm leading-relaxed text-[#9499AB]">
            Assim que os primeiros leads forem salvos no CRM e abordados pelo Copiloto, você acompanhará aqui o funil
            comparativo por categoria e cidade.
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

  const totExt = metrics.reduce((acc, m) => acc + m.extracted, 0);
  const totWa = metrics.reduce((acc, m) => acc + m.with_whatsapp, 0);
  const totSent = metrics.reduce((acc, m) => acc + m.contacted, 0);
  const totRep = metrics.reduce((acc, m) => acc + m.replied, 0);
  const totConv = metrics.reduce((acc, m) => acc + m.converted, 0);

  const top12 = metrics.slice(0, 12);
  const maxExt = Math.max(1, ...top12.map((m) => m.extracted));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-semibold text-white">Conversão por Nicho e Cidade</h2>
        <span className="font-mono-tabular text-xs text-[#9499AB]">
          {metrics.length} segmento(s) monitorado(s){hasActiveFilters ? ' · filtrado' : ''}
        </span>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
        <GlassSpotlight className="surface-card-interactive rounded-2xl p-4">
          <div className="text-xs text-[#9499AB]">Leads no CRM</div>
          <div className="font-mono-tabular mt-1.5 text-2xl font-semibold text-white">{totExt}</div>
        </GlassSpotlight>
        <GlassSpotlight className="surface-card-interactive rounded-2xl p-4">
          <div className="text-xs text-[#9499AB]">Com WhatsApp</div>
          <div className="font-mono-tabular mt-1.5 text-xl font-semibold text-emerald-400">
            {totWa}{' '}
            <span className="text-xs font-normal text-[#64697B]">
              ({((totWa / Math.max(1, totExt)) * 100).toFixed(1)}%)
            </span>
          </div>
        </GlassSpotlight>
        <GlassSpotlight className="surface-card-interactive rounded-2xl p-4">
          <div className="text-xs text-[#9499AB]">Contatados</div>
          <div className="font-mono-tabular mt-1.5 text-xl font-semibold text-indigo-300">
            {totSent}{' '}
            <span className="text-xs font-normal text-[#64697B]">
              ({((totSent / Math.max(1, totExt)) * 100).toFixed(1)}%)
            </span>
          </div>
        </GlassSpotlight>
        <GlassSpotlight className="surface-card-interactive rounded-2xl p-4">
          <div className="text-xs text-[#9499AB]">Em Conversa / Resp.</div>
          <div className="font-mono-tabular mt-1.5 text-xl font-semibold text-amber-300">
            {totRep}{' '}
            <span className="text-xs font-normal text-[#64697B]">
              ({((totRep / Math.max(1, totSent)) * 100).toFixed(1)}%)
            </span>
          </div>
        </GlassSpotlight>
        <GlassSpotlight className="surface-card-interactive rounded-2xl p-4">
          <div className="text-xs text-[#9499AB]">Convertidos</div>
          <div className="font-mono-tabular mt-1.5 text-2xl font-semibold text-white">{totConv}</div>
        </GlassSpotlight>
      </div>

      {/* Funnel & Reply Rate Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="surface-card rounded-2xl p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">Funil por Categoria</h3>
            <div className="flex items-center gap-3 text-[11px] text-[#9499AB]">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-indigo-500" /> Extraídos
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-emerald-400" /> WA
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-amber-400" /> Enviados
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-white" /> Resp.
              </span>
            </div>
          </div>
          <div className="space-y-3">
            {top12.map((row, i) => (
              <div key={`${row.category}-${row.city}-${i}`} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs text-[#9499AB]">
                  <span className="truncate text-[#F4F5F8]">
                    {row.category} <span className="text-[#64697B]">({row.city})</span>
                  </span>
                  <span className="font-mono-tabular shrink-0 whitespace-nowrap">
                    {row.extracted} / {row.with_whatsapp} / {row.contacted} / {row.replied}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-400 transition-all duration-500 ease-out"
                      style={{ width: `${Math.round((row.extracted / maxExt) * 100)}%` }}
                    />
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                    <div
                      className="h-full rounded-full bg-emerald-400 transition-all duration-500 ease-out"
                      style={{ width: `${Math.round((row.with_whatsapp / maxExt) * 100)}%` }}
                    />
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                    <div
                      className="h-full rounded-full bg-amber-400 transition-all duration-500 ease-out"
                      style={{ width: `${Math.round((row.contacted / maxExt) * 100)}%` }}
                    />
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                    <div
                      className="h-full rounded-full bg-white transition-all duration-500 ease-out"
                      style={{ width: `${Math.round((row.replied / maxExt) * 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="surface-card rounded-2xl p-5">
          <h3 className="mb-4 text-sm font-semibold text-white">Taxa de Resposta por Categoria</h3>
          <div className="space-y-3">
            {top12.map((row, i) => (
              <div key={`${row.category}-${row.city}-${i}`} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate text-[#F4F5F8]">
                    {row.category} <span className="text-[#64697B]">· {row.city}</span>
                  </span>
                  <span className="font-mono-tabular shrink-0 text-indigo-300 whitespace-nowrap">
                    {row.reply_rate_pct}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-sky-400 transition-all duration-500 ease-out"
                    style={{ width: `${Math.min(100, row.reply_rate_pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Detailed Table */}
      <div className="surface-card overflow-auto rounded-2xl">
        <table className="min-w-full divide-y divide-white/[0.07] text-left text-xs">
          <thead className="bg-[#0B0F1A]/85 text-[#9499AB] backdrop-blur-md">
            <tr>
              <th className="px-4 py-3 font-medium">Categoria</th>
              <th className="px-4 py-3 font-medium">Cidade</th>
              <th className="px-4 py-3 text-right font-medium">Extraídos</th>
              <th className="px-4 py-3 text-right font-medium">WhatsApp</th>
              <th className="px-4 py-3 text-right font-medium">Contatados</th>
              <th className="px-4 py-3 text-right font-medium">Respostas</th>
              <th className="px-4 py-3 text-right font-medium">Convertidos</th>
              <th className="px-4 py-3 text-right font-medium">Score Médio</th>
              <th className="px-4 py-3 text-right font-medium">Taxa Envio</th>
              <th className="px-4 py-3 text-right font-medium">Taxa Resp.</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05] text-[#9499AB]">
            {metrics.map((m, idx) => (
              <tr key={`${m.category}-${m.city}-${idx}`} className="transition-colors hover:bg-white/[0.03]">
                <td className="px-4 py-3 font-medium text-[#F4F5F8]">{m.category}</td>
                <td className="px-4 py-3">{m.city}</td>
                <td className="font-mono-tabular px-4 py-3 text-right text-[#F4F5F8]">{m.extracted}</td>
                <td className="font-mono-tabular px-4 py-3 text-right">{m.with_whatsapp}</td>
                <td className="font-mono-tabular px-4 py-3 text-right">{m.contacted}</td>
                <td className="font-mono-tabular px-4 py-3 text-right">{m.replied}</td>
                <td className="font-mono-tabular px-4 py-3 text-right text-emerald-400">{m.converted}</td>
                <td className="font-mono-tabular px-4 py-3 text-right text-indigo-300">{m.avg_opportunity_score}</td>
                <td className="font-mono-tabular px-4 py-3 text-right">{m.send_rate_pct}%</td>
                <td className="font-mono-tabular px-4 py-3 text-right text-[#F4F5F8]">{m.reply_rate_pct}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
