import { ArrowRight, ArrowUpRight, Globe, ShieldCheck, Sparkles, Workflow } from 'lucide-react';
import heroShowcaseImg from '../../src/assets/images/hero_prospeccao_glass_1797829100486.jpg';
import diagRadarImg from '../../src/assets/images/diagnostico_ssl_glass_1797829100432.jpg';
import whatsappCopilotImg from '../../src/assets/images/copiloto_whatsapp_glass_1797829102240.jpg';
import crmPipelineImg from '../../src/assets/images/pipeline_crm_glass_1797829102925.jpg';
import { ImageWithFallback } from './ImageWithFallback.tsx';
import { GlassSpotlight, Reveal } from './MotionReveal.tsx';

export type WorkspaceTabTarget = 'extract' | 'copilot' | 'kanban' | 'followup' | 'metrics' | 'ai';

interface LandingOverviewProps {
  onOpenWorkspace: (tab?: WorkspaceTabTarget, openConfigDrawer?: boolean) => void;
}

export function LandingOverview({ onOpenWorkspace }: LandingOverviewProps) {
  return (
    <div className="relative overflow-x-clip text-[#F5F7FF]">
      {/* Hero Section with Architectural Grid & Liquid Glass Stage */}
      <section className="relative border-b border-white/[0.08]">
        <div
          aria-hidden="true"
          className="bg-architectural-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_78%_68%_at_50%_18%,#000_32%,transparent_100%)]"
        />

        <div className="relative mx-auto max-w-[1280px] px-5 pb-20 pt-14 sm:px-6 lg:px-10 lg:pb-28 lg:pt-24">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-14">
            <Reveal className="space-y-7 lg:col-span-6" delayMs={20}>
              <p className="text-xs font-medium tracking-wide text-[#9DA6BE]">
                Prospecção Local e Corporativa <span aria-hidden="true" className="mx-1 text-white/25">·</span>{' '}
                Auditoria Real de Domínios <span aria-hidden="true" className="mx-1 text-white/25">·</span>{' '}
                Copiloto WhatsApp
              </p>

              <h1 className="font-display text-balance text-[2.35rem] font-bold leading-[1.05] tracking-[-0.03em] text-white sm:text-5xl lg:text-[3.65rem]">
                Prospecção B2B com diagnóstico real e cadência segura.
              </h1>

              <p className="max-w-xl text-[15px] leading-relaxed text-[#9DA6BE] sm:text-base">
                Extraia negócios locais e empresas corporativas do OpenStreetMap ou Outscraper, valide sites, HTTPS,
                páginas desatualizadas e CNPJs ao vivo, filtre oportunidades por dor digital e aborde no WhatsApp com
                trava anti-ban.
              </p>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenWorkspace('extract', true)}
                  className="liquid-btn-light group inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-[#06080F] whitespace-nowrap shrink-0"
                >
                  Iniciar Extração no Workspace
                  <ArrowRight
                    className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </button>
                <a
                  href="#capacidades"
                  className="group inline-flex items-center gap-1.5 text-sm font-medium text-[#9DA6BE] transition duration-150 hover:text-white whitespace-nowrap shrink-0"
                >
                  Explorar arquitetura
                  <ArrowUpRight
                    className="h-4 w-4 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </a>
              </div>
            </Reveal>

            {/* Fluid Canvas-Integrated Showcase Visual */}
            <Reveal className="lg:col-span-6" delayMs={140}>
              <div className="relative">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-8 rounded-full bg-[radial-gradient(circle,rgba(99,102,241,0.22)_0%,rgba(56,189,248,0.1)_42%,transparent_72%)] blur-3xl"
                />
                <ImageWithFallback
                  src={heroShowcaseImg}
                  alt="Mapa isométrico escuro com pinos de negócios locais conectados por feixes luminosos a painéis de diagnóstico digital em vidro líquido"
                  aspectClass="aspect-video"
                  wrapperClassName="animate-hero-float"
                  fallbackLabel="Vértice B2B · Núcleo de Prospecção"
                />
              </div>
            </Reveal>
          </div>

          {/* Glass Specification Strip */}
          <Reveal delayMs={220}>
            <div className="surface-card mt-16 grid grid-cols-2 gap-x-8 gap-y-6 rounded-2xl px-6 py-7 sm:grid-cols-4 sm:px-8">
              <div>
                <div className="font-mono-tabular text-2xl font-semibold tracking-tight text-white">07</div>
                <div className="mt-1.5 text-xs leading-relaxed text-[#9DA6BE]">
                  Status digitais auditados por domínio em tempo real
                </div>
              </div>
              <div>
                <div className="font-mono-tabular text-2xl font-semibold tracking-tight text-white">05</div>
                <div className="mt-1.5 text-xs leading-relaxed text-[#9DA6BE]">
                  Chaves de deduplicação cruzada no Mini-CRM
                </div>
              </div>
              <div>
                <div className="font-mono-tabular text-2xl font-semibold tracking-tight text-white">10 / 20 / 40</div>
                <div className="mt-1.5 text-xs leading-relaxed text-[#9DA6BE]">
                  Limites progressivos de aquecimento anti-ban
                </div>
              </div>
              <div>
                <div className="font-mono-tabular text-2xl font-semibold tracking-tight text-white">XLSX · CSV</div>
                <div className="mt-1.5 text-xs leading-relaxed text-[#9DA6BE]">
                  Exportação filtrada e sincronização direta com funil
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Capabilities Asymmetric Liquid Glass Bento Grid */}
      <section id="capacidades" className="border-b border-white/[0.08] py-20 lg:py-28">
        <div className="mx-auto max-w-[1280px] px-5 sm:px-6 lg:px-10">
          <Reveal className="mb-14 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs font-medium tracking-wide text-indigo-300">Capacidades do Motor</p>
              <h2 className="font-display text-balance text-2xl font-semibold tracking-[-0.02em] text-white sm:text-4xl">
                Da descoberta geográfica à conversão no Kanban em um fluxo contínuo.
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-[#9DA6BE]">
              Cada módulo compartilha a mesma base auditada e responde aos filtros globais de status digital e score
              comercial.
            </p>
          </Reveal>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* 01 */}
            <Reveal className="lg:col-span-7" delayMs={40}>
              <GlassSpotlight
                as="article"
                className="surface-card-interactive flex h-full flex-col justify-between rounded-2xl p-7"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs text-[#6C758F]">
                    <span>
                      <span className="font-mono-tabular text-[#C4CCE2]">01.</span> Extração Multi-Modo
                    </span>
                    <Globe className="h-4 w-4 text-indigo-300" aria-hidden="true" />
                  </div>
                  <h3 className="font-display text-xl font-semibold tracking-tight text-white">
                    Captação local de empresas com e sem site
                  </h3>
                  <p className="text-sm leading-relaxed text-[#9DA6BE]">
                    Consulte múltiplos nichos e cidades em paralelo. O modo Local preserva estabelecimentos sem site ou
                    apoiados apenas em Instagram e Linktree para gerar oportunidades imediatas de venda consultiva; o
                    modo Corporativo filtra domínios ativos com e-mail verificado via MX.
                  </p>
                </div>
                <div className="mt-7 flex items-center justify-between border-t border-white/[0.08] pt-4 text-xs">
                  <span className="text-[#6C758F]">Normalização E.164 brasileira automática</span>
                  <button
                    type="button"
                    onClick={() => onOpenWorkspace('extract', true)}
                    className="group inline-flex items-center gap-1 font-medium text-indigo-300 transition hover:text-white whitespace-nowrap shrink-0"
                  >
                    Configurar busca
                    <ArrowRight
                      className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </GlassSpotlight>
            </Reveal>

            {/* 02 */}
            <Reveal className="lg:col-span-5" delayMs={100}>
              <GlassSpotlight
                as="article"
                className="surface-card-interactive flex h-full flex-col justify-between rounded-2xl p-7"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs text-[#6C758F]">
                    <span>
                      <span className="font-mono-tabular text-[#C4CCE2]">02.</span> Verificador Real &amp; CNPJ
                    </span>
                    <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  </div>
                  <h3 className="font-display text-xl font-semibold tracking-tight text-white">
                    Score de Oportunidade baseado em dor técnica real
                  </h3>
                  <p className="text-sm leading-relaxed text-[#9DA6BE]">
                    Auditoria paralela de HTTPS/SSL, disponibilidade HTTP, viewport mobile, sinais de site desatualizado
                    e enriquecimento de CNPJ/QSA via BrasilAPI com link clicável e teste ao vivo.
                  </p>
                </div>
                <div className="mt-7 flex items-center justify-between border-t border-white/[0.08] pt-4 text-xs">
                  <span className="font-mono-tabular text-[#6C758F]">Score comercial 0–100</span>
                  <button
                    type="button"
                    onClick={() => onOpenWorkspace('extract')}
                    className="group inline-flex items-center gap-1 font-medium text-indigo-300 transition hover:text-white whitespace-nowrap shrink-0"
                  >
                    Ver diagnósticos
                    <ArrowRight
                      className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </GlassSpotlight>
            </Reveal>

            {/* 03 */}
            <Reveal className="lg:col-span-5" delayMs={140}>
              <GlassSpotlight
                as="article"
                className="surface-card-interactive flex h-full flex-col justify-between rounded-2xl p-7"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs text-[#6C758F]">
                    <span>
                      <span className="font-mono-tabular text-[#C4CCE2]">03.</span> Copiloto WhatsApp &amp; Central IA
                    </span>
                    <Sparkles className="h-4 w-4 text-sky-300" aria-hidden="true" />
                  </div>
                  <h3 className="font-display text-xl font-semibold tracking-tight text-white">
                    Abordagem contextual com proteção de chip
                  </h3>
                  <p className="text-sm leading-relaxed text-[#9DA6BE]">
                    Gere abordagens personalizadas com Spintax ou IA, qualifique leads por urgência comercial, pesquise
                    dossiês no Google e transcreva áudios recebidos no WhatsApp respeitando cota e cooldown.
                  </p>
                </div>
                <div className="mt-7 flex items-center justify-between border-t border-white/[0.08] pt-4 text-xs">
                  <span className="text-[#6C758F]">Bloqueio automático de 0800 e inválidos</span>
                  <button
                    type="button"
                    onClick={() => onOpenWorkspace('copilot')}
                    className="group inline-flex items-center gap-1 font-medium text-indigo-300 transition hover:text-white whitespace-nowrap shrink-0"
                  >
                    Abrir Copiloto
                    <ArrowRight
                      className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </GlassSpotlight>
            </Reveal>

            {/* 04 */}
            <Reveal className="lg:col-span-7" delayMs={200}>
              <GlassSpotlight
                as="article"
                className="surface-card-interactive flex h-full flex-col justify-between rounded-2xl p-7"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs text-[#6C758F]">
                    <span>
                      <span className="font-mono-tabular text-[#C4CCE2]">04.</span> Mini-CRM, Retomada &amp; Métricas
                    </span>
                    <Workflow className="h-4 w-4 text-amber-400" aria-hidden="true" />
                  </div>
                  <h3 className="font-display text-xl font-semibold tracking-tight text-white">
                    Pipeline de 5 estágios com fila automática de silêncio
                  </h3>
                  <p className="text-sm leading-relaxed text-[#9DA6BE]">
                    Organize contatos em Pronto para envio, Contatado, Em conversa, Convertido e Descartado sem
                    duplicatas entre campanhas. Leads sem resposta entram automaticamente em Retomar Hoje após 24h, 48h
                    ou 72h com taxa de resposta calculada por nicho e cidade.
                  </p>
                </div>
                <div className="mt-7 flex items-center justify-between border-t border-white/[0.08] pt-4 text-xs">
                  <span className="text-[#6C758F]">Filtros globais sincronizados entre todas as abas</span>
                  <button
                    type="button"
                    onClick={() => onOpenWorkspace('kanban')}
                    className="group inline-flex items-center gap-1 font-medium text-indigo-300 transition hover:text-white whitespace-nowrap shrink-0"
                  >
                    Abrir Mini-CRM
                    <ArrowRight
                      className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </GlassSpotlight>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Alternating Editorial Deep-Dives */}
      <section id="diagnostico" className="border-b border-white/[0.08] py-20 lg:py-28">
        <div className="mx-auto max-w-[1280px] space-y-24 px-5 sm:px-6 lg:space-y-32 lg:px-10">
          {/* Row 1 */}
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-14">
            <Reveal className="space-y-5 lg:col-span-6">
              <p className="text-xs font-medium tracking-wide text-indigo-300">Diagnóstico Técnico Automatizado</p>
              <h2 className="font-display text-balance text-2xl font-semibold tracking-[-0.02em] text-white sm:text-3xl">
                Cada lead chega com evidência técnica e URL verificável em um clique.
              </h2>
              <p className="text-sm leading-relaxed text-[#9DA6BE]">
                Em vez de planilhas brutas com links quebrados, o motor classifica cada empresa em sete estados
                objetivos: sem site, apenas rede/agregador, fora do ar, estacionado, sem SSL, desatualizado ou ativo em
                HTTPS. Filtre exatamente a dor que você vende e teste qualquer URL ao vivo antes de abordar.
              </p>
              <div className="grid grid-cols-1 gap-4 border-t border-white/[0.08] pt-5 text-xs text-[#9DA6BE] sm:grid-cols-2">
                <div>
                  <div className="font-medium text-white">Filtros Globais por Status &amp; Score</div>
                  <p className="mt-1 leading-relaxed">
                    Isole empresas sem site, sem SSL ou inativas dentro de qualquer faixa de score comercial.
                  </p>
                </div>
                <div>
                  <div className="font-medium text-white">Auditoria Ao Vivo &amp; Ferramentas</div>
                  <p className="mt-1 leading-relaxed">
                    Abra o site direto, cheque HTTPS/viewport ou envie ao PageSpeed e SSL Labs em um clique.
                  </p>
                </div>
              </div>
            </Reveal>
            <Reveal className="lg:col-span-6" delayMs={100}>
              <div className="relative">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-6 rounded-full bg-[radial-gradient(circle,rgba(99,102,241,0.18)_0%,rgba(56,189,248,0.08)_46%,transparent_74%)] blur-3xl"
                />
                <ImageWithFallback
                  src={diagRadarImg}
                  alt="Janela web translúcida auditada por feixe diagnóstico com escudo de cadeado SSL verde, alerta âmbar e globo em radar"
                  aspectClass="aspect-[4/3]"
                  fallbackLabel="Auditoria HTML, SSL e CNPJ"
                />
              </div>
            </Reveal>
          </div>

          {/* Row 2 */}
          <div id="copiloto" className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-14">
            <Reveal className="order-2 lg:order-1 lg:col-span-6" delayMs={100}>
              <div className="relative">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-6 rounded-full bg-[radial-gradient(circle,rgba(16,185,129,0.16)_0%,rgba(99,102,241,0.09)_48%,transparent_74%)] blur-3xl"
                />
                <ImageWithFallback
                  src={whatsappCopilotImg}
                  alt="Cápsulas de mensagens em vidro atravessando um escudo cristalino de proteção anti-ban com ritmo controlado"
                  aspectClass="aspect-[4/3]"
                  fallbackLabel="Copiloto WhatsApp & Modo Seguro"
                />
              </div>
            </Reveal>
            <Reveal className="order-1 space-y-5 lg:order-2 lg:col-span-6">
              <p className="text-xs font-medium tracking-wide text-indigo-300">Copiloto &amp; Proteção Operacional</p>
              <h2 className="font-display text-balance text-2xl font-semibold tracking-[-0.02em] text-white sm:text-3xl">
                Ritmo humano de envio com inteligência comercial integrada.
              </h2>
              <p className="text-sm leading-relaxed text-[#9DA6BE]">
                Defina cotas diárias de aquecimento, janela comercial e cooldown entre disparos. Qualifique cada lead
                com IA, consulte informações recentes no Google Search e abra o WhatsApp com mensagem contextual pronta
                para revisão.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenWorkspace('copilot')}
                  className="liquid-btn-glass group inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-white whitespace-nowrap shrink-0"
                >
                  Acessar Copiloto
                  <ArrowRight
                    className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenWorkspace('ai')}
                  className="liquid-btn-glass inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-[#C4CCE2] hover:text-white whitespace-nowrap shrink-0"
                >
                  Explorar Central IA
                </button>
              </div>
            </Reveal>
          </div>

          {/* Row 3 */}
          <div id="pipeline" className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-14">
            <Reveal className="space-y-5 lg:col-span-6">
              <p className="text-xs font-medium tracking-wide text-indigo-300">Mini-CRM &amp; Inteligência de Funil</p>
              <h2 className="font-display text-balance text-2xl font-semibold tracking-[-0.02em] text-white sm:text-3xl">
                Acompanhe conversões por nicho e nunca perca o timing do follow-up.
              </h2>
              <p className="text-sm leading-relaxed text-[#9DA6BE]">
                Mova oportunidades pelo Kanban com atualização instantânea, identifique quais segmentos e cidades
                convertem melhor e ative a fila de retomada automática assim que o prazo de silêncio expirar.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenWorkspace('kanban')}
                  className="liquid-btn-glass inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-white whitespace-nowrap shrink-0"
                >
                  Explorar Mini-CRM
                </button>
                <button
                  type="button"
                  onClick={() => onOpenWorkspace('metrics')}
                  className="liquid-btn-glass inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-[#C4CCE2] hover:text-white whitespace-nowrap shrink-0"
                >
                  Métricas por Nicho
                </button>
              </div>
            </Reveal>
            <Reveal className="lg:col-span-6" delayMs={100}>
              <div className="relative">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-6 rounded-full bg-[radial-gradient(circle,rgba(99,102,241,0.18)_0%,rgba(16,185,129,0.08)_48%,transparent_74%)] blur-3xl"
                />
                <ImageWithFallback
                  src={crmPipelineImg}
                  alt="Cinco colunas Kanban translúcidas em perspectiva com cartões de leads avançando até gráfico crescente de conversão por nicho"
                  aspectClass="aspect-[4/3]"
                  fallbackLabel="Kanban, Retomada e Métricas"
                />
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Final Liquid Glass Conversion Banner */}
      <section className="py-20 lg:py-24">
        <div className="mx-auto max-w-[1280px] px-5 sm:px-6 lg:px-10">
          <Reveal>
            <GlassSpotlight className="surface-card-interactive rounded-3xl p-8 sm:p-12">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[radial-gradient(circle,rgba(99,102,241,0.28)_0%,rgba(56,189,248,0.08)_45%,transparent_72%)] blur-2xl"
              />
              <div className="relative flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
                <div className="max-w-2xl space-y-2.5">
                  <p className="text-xs font-medium tracking-wide text-indigo-300">Pronto para operar</p>
                  <h2 className="font-display text-balance text-2xl font-semibold tracking-[-0.02em] text-white sm:text-3xl">
                    Configure nichos e cidades e gere sua próxima lista qualificada em segundos.
                  </h2>
                  <p className="text-sm leading-relaxed text-[#9DA6BE]">
                    Abra o Workspace, aplique filtros globais por status do site e faixa de score comercial e conduza
                    todo o funil em uma única tela.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenWorkspace('extract', true)}
                  className="liquid-btn-light group inline-flex items-center gap-2 rounded-xl px-6 py-3.5 text-sm font-semibold text-[#06080F] whitespace-nowrap shrink-0"
                >
                  Abrir Workspace Agora
                  <ArrowRight
                    className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </button>
              </div>
            </GlassSpotlight>
          </Reveal>
        </div>
      </section>

      {/* Quiet Architectural Glass Footer */}
      <footer className="border-t border-white/[0.08] py-10">
        <div className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-4 px-5 text-xs text-[#6C758F] sm:flex-row sm:items-center sm:px-6 lg:px-10">
          <div className="flex items-center gap-3">
            <span className="font-display text-sm font-semibold text-white">Vértice B2B</span>
            <span aria-hidden="true" className="text-white/20">
              ·
            </span>
            <span>Prospecção B2B, Auditoria Web &amp; Copiloto</span>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-[#9DA6BE]">
            <button
              type="button"
              onClick={() => onOpenWorkspace('extract')}
              className="transition-colors hover:text-white"
            >
              Extração
            </button>
            <button
              type="button"
              onClick={() => onOpenWorkspace('copilot')}
              className="transition-colors hover:text-white"
            >
              Copiloto WhatsApp
            </button>
            <button
              type="button"
              onClick={() => onOpenWorkspace('kanban')}
              className="transition-colors hover:text-white"
            >
              Mini-CRM
            </button>
            <button
              type="button"
              onClick={() => onOpenWorkspace('metrics')}
              className="transition-colors hover:text-white"
            >
              Métricas
            </button>
            <button
              type="button"
              onClick={() => onOpenWorkspace('ai')}
              className="transition-colors hover:text-white"
            >
              Central IA
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
