import { useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  MapPin,
  MessageSquare,
  Mic,
  Search,
  Send,
  Sparkles,
  Square,
  Upload,
} from 'lucide-react';
import {
  formatDigitalStatusLabel,
  normalizeSafeHttpUrl,
  type AudioTranscriptionResult,
  type ChatTurnMessage,
  type CRMLead,
  type DocumentAnalysisResult,
  type LeadRecord,
  type MapsDiscoverResult,
  type SearchIntelResult,
  type SemanticMatchRow,
} from '../types.ts';

type AiToolView = 'chat' | 'search_maps' | 'semantic' | 'docs' | 'audio';

interface AiHubTabProps {
  extractedLeads: LeadRecord[];
  crmLeads: CRMLead[];
  offerPitch: string;
  onApplyOfferPitch: (newPitch: string) => void;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo no navegador.'));
    reader.readAsDataURL(file);
  });
}

function resolveDocMimeType(file: File): string {
  if (file.type) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (lower.endsWith('.xlsx')) return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (lower.endsWith('.pptx')) return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.txt')) return 'text/plain';
  return '';
}

function resolveAudioMimeType(file: File): string {
  if (file.type) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.ogg') || lower.endsWith('.opus')) return 'audio/ogg';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.m4a')) return 'audio/mp4';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.webm')) return 'audio/webm';
  return 'audio/ogg';
}

const CHAT_STARTERS = [
  'Crie 3 respostas curtas para quando o cliente diz "já tenho quem faz meu site".',
  'Qual a melhor cadência de 3 mensagens no WhatsApp para clínicas sem site?',
  'Como abordar uma empresa que só usa Instagram sem parecer vendedor invasivo?',
];

export function AiHubTab({
  extractedLeads,
  crmLeads,
  offerPitch,
  onApplyOfferPitch,
}: AiHubTabProps) {
  const [subView, setSubView] = useState<AiToolView>('chat');

  // 1. Multi-turn B2B Sales Chat
  const [chatModel, setChatModel] = useState<'gemini-4-hydrogen' | 'gemini-3.5-flash-lite'>('gemini-4-hydrogen');
  const [chatMessages, setChatMessages] = useState<ChatTurnMessage[]>([
    {
      role: 'model',
      text: 'Olá! Sou seu Consultor Comercial B2B. Posso ajudar a montar scripts de WhatsApp, quebrar objeções, definir cadências de follow-up ou refinar seu pitch para qualquer nicho.',
    },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // 2. Search & Maps Grounding
  const [intelMode, setIntelMode] = useState<'search' | 'maps'>('search');
  const [intelQuery, setIntelQuery] = useState('');
  const [useGeoLocation, setUseGeoLocation] = useState(false);
  const [intelLoading, setIntelLoading] = useState(false);
  const [intelError, setIntelError] = useState<string | null>(null);
  const [searchResult, setSearchResult] = useState<SearchIntelResult | null>(null);
  const [mapsResult, setMapsResult] = useState<MapsDiscoverResult | null>(null);

  // 3. Semantic ICP Match (gemini-embedding-2)
  const [semanticQuery, setSemanticQuery] = useState(offerPitch);
  const [semanticLoading, setSemanticLoading] = useState(false);
  const [semanticError, setSemanticError] = useState<string | null>(null);
  const [semanticMatches, setSemanticMatches] = useState<SemanticMatchRow[]>([]);

  // 4. Document Analysis (PDF, DOCX, XLSX, PPTX)
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docQuestion, setDocQuestion] = useState('');
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [docResult, setDocResult] = useState<DocumentAnalysisResult | null>(null);
  const [pitchApplied, setPitchApplied] = useState(false);

  // 5. WhatsApp Audio Transcription (gemini-3.5-transcribe)
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioLeadCtx, setAudioLeadCtx] = useState('');
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [audioResult, setAudioResult] = useState<AudioTranscriptionResult | null>(null);
  const [recording, setRecording] = useState(false);
  const [copiedReply, setCopiedReply] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  const combinedLeadCount = extractedLeads.length > 0 ? extractedLeads.length : crmLeads.length;

  const handleSendChat = async (overrideMessage?: string) => {
    const text = (overrideMessage ?? chatInput).trim();
    if (!text || chatLoading) return;
    setChatError(null);
    const nextHistory: ChatTurnMessage[] = [...chatMessages, { role: 'user', text }];
    setChatMessages(nextHistory);
    setChatInput('');
    setChatLoading(true);

    try {
      const workspaceSummary = `Leads extraídos filtrados: ${extractedLeads.length}; Leads filtrados no Mini-CRM: ${crmLeads.length}.`;
      const resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          history: chatMessages,
          message: text,
          model: chatModel,
          offerPitch,
          workspaceSummary,
        }),
      });
      const data = (await resp.json()) as { reply?: string; error?: string };
      if (!resp.ok || !data.reply) {
        setChatError(data.error || 'Falha ao obter resposta do consultor IA.');
        return;
      }
      setChatMessages([...nextHistory, { role: 'model', text: data.reply }]);
    } catch {
      setChatError('Erro de rede ao conversar com o Consultor IA.');
    } finally {
      setChatLoading(false);
    }
  };

  const handleRunIntel = async () => {
    const q = intelQuery.trim();
    if (!q || intelLoading) return;
    setIntelLoading(true);
    setIntelError(null);

    try {
      if (intelMode === 'search') {
        const resp = await fetch('/api/ai/search-intel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: q }),
        });
        const data = (await resp.json()) as SearchIntelResult & { error?: string };
        if (!resp.ok) {
          setIntelError(data.error || 'Erro na pesquisa Google Search.');
          return;
        }
        setSearchResult(data);
        setMapsResult(null);
      } else {
        let latLng: { latitude: number; longitude: number } | null = null;
        if (useGeoLocation && 'geolocation' in navigator) {
          latLng = await new Promise<{ latitude: number; longitude: number } | null>((resolve) => {
            navigator.geolocation.getCurrentPosition(
              (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
              () => resolve(null),
              { timeout: 5000 },
            );
          });
        }

        const resp = await fetch('/api/ai/maps-discover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: q, latLng }),
        });
        const data = (await resp.json()) as MapsDiscoverResult & { error?: string };
        if (!resp.ok) {
          setIntelError(data.error || 'Erro na consulta Google Maps.');
          return;
        }
        setMapsResult(data);
        setSearchResult(null);
      }
    } catch {
      setIntelError('Erro de rede ao executar pesquisa com IA.');
    } finally {
      setIntelLoading(false);
    }
  };

  const handleRunSemanticMatch = async () => {
    const q = semanticQuery.trim();
    if (!q || semanticLoading) return;
    setSemanticLoading(true);
    setSemanticError(null);

    try {
      const sourceLeads =
        extractedLeads.length > 0
          ? extractedLeads.map((l, idx) => ({
              id: String(l.place_id || idx),
              company_name: l.company_name,
              category: l.category || '',
              city: l.city || '',
              digital_status: l.digital_status || '',
              commercial_diagnosis: l.commercial_diagnosis || '',
              site_details: l.site_details || '',
              opportunity_score: l.opportunity_score ?? l.lead_score ?? 0,
            }))
          : crmLeads.map((l) => ({
              id: String(l.id),
              company_name: l.company_name,
              category: l.category,
              city: l.city,
              digital_status: l.digital_status,
              commercial_diagnosis: l.commercial_diagnosis,
              site_details: l.site_details,
              opportunity_score: l.opportunity_score,
            }));

      const resp = await fetch('/api/ai/semantic-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, leads: sourceLeads }),
      });
      const data = (await resp.json()) as { matches?: SemanticMatchRow[]; error?: string };
      if (!resp.ok || !data.matches) {
        setSemanticError(data.error || 'Não foi possível calcular a afinidade semântica.');
        return;
      }
      setSemanticMatches(data.matches);
    } catch {
      setSemanticError('Erro de rede ao executar busca semântica.');
    } finally {
      setSemanticLoading(false);
    }
  };

  const handleAnalyzeDoc = async () => {
    if (!docFile || docLoading) return;
    setDocLoading(true);
    setDocError(null);
    setPitchApplied(false);

    try {
      const mimeType = resolveDocMimeType(docFile);
      if (!mimeType) {
        setDocError('Formato não reconhecido. Envie PDF, DOCX, XLSX, PPTX, CSV ou TXT.');
        return;
      }
      const base64Data = await readFileAsBase64(docFile);
      const resp = await fetch('/api/ai/analyze-doc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: docFile.name,
          mimeType,
          base64Data,
          question: docQuestion.trim() || undefined,
        }),
      });
      const data = (await resp.json()) as { analysis?: DocumentAnalysisResult; error?: string };
      if (!resp.ok || !data.analysis) {
        setDocError(data.error || 'Falha ao analisar documento.');
        return;
      }
      setDocResult(data.analysis);
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Erro ao enviar documento.');
    } finally {
      setDocLoading(false);
    }
  };

  const transcribeBlobOrFile = async (file: File) => {
    setAudioLoading(true);
    setAudioError(null);
    setCopiedReply(false);
    try {
      const base64Data = await readFileAsBase64(file);
      const mimeType = resolveAudioMimeType(file);
      const resp = await fetch('/api/ai/transcribe-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mimeType,
          base64Data,
          offerPitch,
          leadContext: audioLeadCtx.trim() || undefined,
          generateReply: true,
        }),
      });
      const data = (await resp.json()) as AudioTranscriptionResult & { error?: string };
      if (!resp.ok || !data.transcript) {
        setAudioError(data.error || 'Não foi possível transcrever o áudio.');
        return;
      }
      setAudioResult({
        transcript: data.transcript,
        suggested_reply: data.suggested_reply || null,
      });
    } catch (err) {
      setAudioError(err instanceof Error ? err.message : 'Erro ao processar áudio.');
    } finally {
      setAudioLoading(false);
    }
  };

  const handleToggleRecording = async () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    setAudioError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      recordedChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const mime = recorder.mimeType || 'audio/webm';
        const blob = new Blob(recordedChunksRef.current, { type: mime });
        const recordedFile = new File([blob], 'gravacao_microfone.webm', { type: mime });
        setAudioFile(recordedFile);
        void transcribeBlobOrFile(recordedFile);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setAudioError('Não foi possível acessar o microfone. Verifique a permissão ou envie um arquivo de áudio.');
    }
  };

  const navItems: ReadonlyArray<[AiToolView, string, typeof MessageSquare]> = [
    ['chat', 'Consultor B2B', MessageSquare],
    ['search_maps', 'Google Search & Maps', Globe],
    ['semantic', 'Match Semântico (ICP)', Sparkles],
    ['docs', 'Analisar Documentos', FileText],
    ['audio', 'Áudio WhatsApp', Mic],
  ];

  return (
    <div className="space-y-5">
      {/* Sub-module Switcher */}
      <div className="surface-card flex items-center gap-1.5 overflow-x-auto rounded-2xl p-1.5">
        {navItems.map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubView(key)}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition duration-200 active:scale-[0.97] whitespace-nowrap shrink-0 ${
              subView === key
                ? 'border border-white/[0.16] bg-white/[0.12] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_4px_14px_rgba(0,0,0,0.25)]'
                : 'border border-transparent text-[#9499AB] hover:bg-white/[0.05] hover:text-white'
            }`}
          >
            <Icon className={`h-3.5 w-3.5 ${subView === key ? 'text-indigo-300' : ''}`} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      <div key={subView} className="animate-panel-in">
      {/* 1. Multi-Turn B2B Sales Chatbot */}
      {subView === 'chat' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="surface-card space-y-4 rounded-2xl p-5 lg:col-span-4">
            <div className="space-y-1">
              <h2 className="font-display text-base font-semibold text-white">Consultor Comercial B2B</h2>
              <p className="text-xs leading-relaxed text-[#9499AB]">
                Converse em múltiplos turnos para criar scripts de WhatsApp, contorno de objeções e estratégias por
                nicho usando o contexto do seu pitch atual.
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#9499AB]">Modo de Resposta</label>
              <select
                value={chatModel}
                onChange={(e) => setChatModel(e.target.value as typeof chatModel)}
                className="liquid-well w-full rounded-xl px-3 py-2 text-xs text-[#F4F5F8] focus:outline-none"
              >
                <option value="gemini-4-hydrogen" className="bg-[#0B0F1A]">Estratégico (gemini-4-hydrogen)</option>
                <option value="gemini-3.5-flash-lite" className="bg-[#0B0F1A]">Ultra-rápido (gemini-3.5-flash-lite)</option>
              </select>
            </div>

            <div className="space-y-2 border-t border-white/[0.07] pt-4">
              <div className="text-xs font-medium text-white">Sugestões rápidas</div>
              <div className="space-y-2">
                {CHAT_STARTERS.map((starter, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={chatLoading}
                    onClick={() => void handleSendChat(starter)}
                    className="liquid-well w-full rounded-xl p-3 text-left text-xs leading-relaxed text-[#9499AB] transition hover:border-indigo-400/45 hover:bg-white/[0.06] hover:text-white active:scale-[0.99] disabled:opacity-50"
                  >
                    {starter}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="surface-card flex h-[520px] flex-col rounded-2xl lg:col-span-8">
            <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3">
              <span className="text-xs font-medium text-[#9499AB]">Histórico da Conversa</span>
              <button
                type="button"
                onClick={() =>
                  setChatMessages([
                    {
                      role: 'model',
                      text: 'Conversa reiniciada. Como posso ajudar na sua prospecção B2B hoje?',
                    },
                  ])
                }
                className="text-xs text-[#9499AB] hover:text-white"
              >
                Limpar conversa
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {chatMessages.map((msg, idx) => (
                <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'border border-indigo-400/40 bg-gradient-to-b from-indigo-500/90 to-indigo-600/90 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]'
                        : 'border border-white/[0.1] bg-white/[0.06] text-[#E4E6EE] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              ))}
              {chatLoading && (
                <div className="flex justify-start">
                  <div className="rounded-2xl border border-white/[0.1] bg-white/[0.06] px-4 py-3 text-xs text-[#9499AB]">
                    Elaborando recomendação comercial...
                  </div>
                </div>
              )}
            </div>

            {chatError && (
              <div className="animate-panel-in mx-5 mb-2 rounded-xl border border-rose-400/35 bg-rose-950/35 px-3 py-2 text-xs text-rose-200">
                {chatError}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendChat();
              }}
              className="flex gap-2 border-t border-white/[0.07] p-4"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Pergunte sobre scripts, objeções, precificação ou estratégia..."
                className="liquid-well flex-1 rounded-xl px-3.5 py-2.5 text-xs text-[#F4F5F8] placeholder-[#64697B] focus:outline-none"
              />
              <button
                type="submit"
                disabled={chatLoading || !chatInput.trim()}
                className="liquid-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                Enviar
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 2. Google Search & Google Maps Grounding */}
      {subView === 'search_maps' && (
        <div className="surface-card space-y-5 rounded-2xl p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Pesquisa Ao Vivo (Google Search &amp; Google Maps)
              </h2>
              <p className="mt-0.5 text-xs text-[#9499AB]">
                Pesquise dados atualizados de uma empresa na web ou descubra negócios locais direto no Google Maps.
              </p>
            </div>
            <div className="liquid-well inline-flex rounded-xl p-1">
              <button
                type="button"
                onClick={() => setIntelMode('search')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  intelMode === 'search'
                    ? 'border border-indigo-400/45 bg-indigo-500/80 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                    : 'text-[#9499AB] hover:text-white'
                }`}
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                Google Search
              </button>
              <button
                type="button"
                onClick={() => setIntelMode('maps')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  intelMode === 'maps'
                    ? 'border border-indigo-400/45 bg-indigo-500/80 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                    : 'text-[#9499AB] hover:text-white'
                }`}
              >
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                Google Maps
              </button>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleRunIntel();
            }}
            className="space-y-3"
          >
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={intelQuery}
                onChange={(e) => setIntelQuery(e.target.value)}
                placeholder={
                  intelMode === 'search'
                    ? 'Ex.: Clínica Odontológica Sorriso Campinas SP site instagram'
                    : 'Ex.: Clínicas veterinárias bem avaliadas em Moema, São Paulo'
                }
                className="liquid-well flex-1 rounded-xl px-3.5 py-2.5 text-xs text-[#F4F5F8] placeholder-[#64697B] focus:outline-none"
              />
              <button
                type="submit"
                disabled={intelLoading || !intelQuery.trim()}
                className="liquid-btn-primary inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
              >
                {intelMode === 'search' ? (
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {intelLoading ? 'Consultando...' : intelMode === 'search' ? 'Pesquisar na Web' : 'Buscar no Maps'}
              </button>
            </div>

            {intelMode === 'maps' && (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#9499AB]">
                <input
                  type="checkbox"
                  checked={useGeoLocation}
                  onChange={(e) => setUseGeoLocation(e.target.checked)}
                  className="h-4 w-4 accent-indigo-500"
                />
                Usar minha localização atual (melhora resultados próximos no Google Maps)
              </label>
            )}
          </form>

          {intelError && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-950/30 px-4 py-3 text-xs text-rose-200">
              {intelError}
            </div>
          )}

          {searchResult && (
            <div className="liquid-well animate-panel-in space-y-4 rounded-xl p-5">
              <div className="whitespace-pre-wrap text-xs leading-relaxed text-[#E4E6EE]">
                {searchResult.summary_markdown}
              </div>
              {searchResult.web_sources.length > 0 && (
                <div className="space-y-2 border-t border-white/[0.07] pt-3">
                  <div className="text-xs font-medium text-white">Fontes encontradas (Google Search)</div>
                  <div className="flex flex-wrap gap-2">
                    {searchResult.web_sources.map((src, idx) => {
                      const safeHref = normalizeSafeHttpUrl(src.uri, true);
                      if (!safeHref) return null;
                      return (
                        <a
                          key={idx}
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="liquid-btn-glass inline-flex max-w-xs items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] text-indigo-200 hover:text-white"
                        >
                          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="truncate">{src.title}</span>
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {mapsResult && (
            <div className="liquid-well animate-panel-in space-y-4 rounded-xl p-5">
              <div className="whitespace-pre-wrap text-xs leading-relaxed text-[#E4E6EE]">
                {mapsResult.summary_markdown}
              </div>
              {mapsResult.places.length > 0 && (
                <div className="space-y-2.5 border-t border-white/[0.07] pt-4">
                  <div className="text-xs font-medium text-white">
                    Locais verificados no Google Maps ({mapsResult.places.length})
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {mapsResult.places.map((place, idx) => {
                      const safePlaceUrl = normalizeSafeHttpUrl(place.uri, true);
                      if (!safePlaceUrl) return null;
                      return (
                        <div
                          key={idx}
                          className="space-y-1.5 rounded-xl border border-white/[0.09] bg-white/[0.04] p-3 transition hover:border-white/[0.18]"
                        >
                          <a
                            href={safePlaceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-300 hover:text-indigo-200 hover:underline"
                          >
                            <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                            <span>{place.title}</span>
                            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                          </a>
                          {place.review_snippets.map((rev, rIdx) => {
                            const safeRevHref = rev.uri ? normalizeSafeHttpUrl(rev.uri, true) : null;
                            return (
                              <div key={rIdx} className="text-[11px] text-[#9499AB]">
                                {rev.text && <p className="line-clamp-2">&ldquo;{rev.text}&rdquo;</p>}
                                {safeRevHref && (
                                  <a
                                    href={safeRevHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-indigo-400 hover:underline"
                                  >
                                    Ver avaliação no Maps
                                    <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                                  </a>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3. Semantic Search & ICP Match */}
      {subView === 'semantic' && (
        <div className="surface-card space-y-5 rounded-2xl p-6">
          <div>
            <h2 className="font-display text-base font-semibold text-white">Busca Semântica &amp; Match de ICP</h2>
            <p className="mt-0.5 text-xs text-[#9499AB]">
              Ranqueie seus leads filtrados ({combinedLeadCount} disponíveis) por afinidade real com o seu perfil de
              cliente ideal usando embeddings semânticos.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleRunSemanticMatch();
            }}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <input
              type="text"
              value={semanticQuery}
              onChange={(e) => setSemanticQuery(e.target.value)}
              placeholder="Ex.: clínicas médicas ou odontológicas sem site próprio ou sem SSL precisando de agendamentos"
              className="liquid-well flex-1 rounded-xl px-3.5 py-2.5 text-xs text-[#F4F5F8] placeholder-[#64697B] focus:outline-none"
            />
            <button
              type="submit"
              disabled={semanticLoading || !semanticQuery.trim() || combinedLeadCount === 0}
              className="liquid-btn-primary inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {semanticLoading ? 'Calculando Match...' : 'Ranquear Leads por Afinidade'}
            </button>
          </form>

          {combinedLeadCount === 0 && (
            <div className="liquid-well rounded-xl p-4 text-xs text-[#9499AB]">
              Execute primeiro uma extração, importe leads no Mini-CRM ou ajuste os filtros globais para ranquear por
              similaridade semântica.
            </div>
          )}

          {semanticError && (
            <div className="animate-panel-in rounded-xl border border-rose-400/35 bg-rose-950/35 px-4 py-3 text-xs text-rose-200">
              {semanticError}
            </div>
          )}

          {semanticMatches.length > 0 && (
            <div className="animate-panel-in overflow-auto rounded-xl border border-white/[0.09]">
              <table className="min-w-full divide-y divide-white/[0.07] text-left text-xs">
                <thead className="bg-[#0B0F1A]/85 text-[#9499AB] backdrop-blur-md">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Match ICP</th>
                    <th className="px-4 py-2.5 font-medium">Empresa</th>
                    <th className="px-4 py-2.5 font-medium">Categoria</th>
                    <th className="px-4 py-2.5 font-medium">Cidade</th>
                    <th className="px-4 py-2.5 font-medium">Diagnóstico</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] bg-white/[0.015]">
                  {semanticMatches.map((m) => (
                    <tr key={m.id} className="transition-colors hover:bg-white/[0.04]">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tabular w-9 font-semibold text-indigo-300">
                            {m.similarity_pct}%
                          </span>
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-white/[0.08]">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-sky-400 transition-all duration-500 ease-out"
                              style={{ width: `${m.similarity_pct}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-medium text-[#F4F5F8]">{m.company_name}</td>
                      <td className="px-4 py-2.5 text-[#9499AB]">{m.category || '-'}</td>
                      <td className="px-4 py-2.5 text-[#9499AB]">{m.city || '-'}</td>
                      <td className="px-4 py-2.5 text-amber-300">{formatDigitalStatusLabel(m.digital_status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 4. Analyze Business Documents */}
      {subView === 'docs' && (
        <div className="surface-card space-y-5 rounded-2xl p-6">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Analisador de Propostas, Mídia Kits &amp; Planilhas
            </h2>
            <p className="mt-0.5 text-xs text-[#9499AB]">
              Envie arquivos PDF, Word (.docx), Excel (.xlsx) ou PowerPoint (.pptx) para resumir diferenciais, extrair
              seu pitch pronto para o WhatsApp e tirar dúvidas com base no documento.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-5">
              <label className="liquid-well flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-dashed border-white/20 px-4 py-6 text-center transition hover:border-indigo-400/60 hover:bg-white/[0.04]">
                <Upload className="h-5 w-5 text-indigo-400" aria-hidden="true" />
                <span className="text-xs font-medium text-white">
                  {docFile ? docFile.name : 'Selecionar PDF, DOCX, XLSX ou PPTX'}
                </span>
                <span className="text-[11px] text-[#64697B]">Máximo 15MB</span>
                <input
                  type="file"
                  accept=".pdf,.docx,.xlsx,.pptx,.csv,.txt"
                  onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>

              <div>
                <label className="mb-1.5 block text-xs text-[#9499AB]">
                  Pergunta específica sobre o arquivo (opcional)
                </label>
                <input
                  type="text"
                  value={docQuestion}
                  onChange={(e) => setDocQuestion(e.target.value)}
                  placeholder="Ex.: Quais argumentos de ROI posso usar na primeira mensagem?"
                  className="liquid-well w-full rounded-xl px-3 py-2 text-xs text-[#F4F5F8] placeholder-[#64697B] focus:outline-none"
                />
              </div>

              <button
                type="button"
                disabled={!docFile || docLoading}
                onClick={() => void handleAnalyzeDoc()}
                className="liquid-btn-primary inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold disabled:opacity-50"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                {docLoading ? 'Analisando arquivo...' : 'Analisar Documento com IA'}
              </button>

              {docError && (
                <div className="animate-panel-in rounded-xl border border-rose-400/35 bg-rose-950/35 px-3.5 py-2.5 text-xs text-rose-200">
                  {docError}
                </div>
              )}
            </div>

            <div className="lg:col-span-7">
              {docResult ? (
                <div className="liquid-well animate-panel-in space-y-4 rounded-xl p-5 text-xs">
                  <div>
                    <div className="font-semibold text-white">Resumo Executivo</div>
                    <p className="mt-1 leading-relaxed text-[#9499AB]">{docResult.summary}</p>
                  </div>

                  {docResult.suggested_pitch && (
                    <div className="space-y-2 rounded-xl border border-indigo-400/35 bg-indigo-500/15 p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-indigo-100">Pitch Sugerido para o Copiloto</span>
                        <button
                          type="button"
                          onClick={() => {
                            onApplyOfferPitch(docResult.suggested_pitch);
                            setPitchApplied(true);
                          }}
                          className="liquid-btn-primary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                        >
                          <Check className="h-3 w-3" aria-hidden="true" />
                          {pitchApplied ? 'Aplicado no Copiloto' : 'Aplicar no Copiloto'}
                        </button>
                      </div>
                      <p className="text-white">{docResult.suggested_pitch}</p>
                    </div>
                  )}

                  {docResult.key_points.length > 0 && (
                    <div>
                      <div className="font-semibold text-white">Pontos-Chave</div>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#9499AB]">
                        {docResult.key_points.map((pt, i) => (
                          <li key={i}>{pt}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {docResult.target_niches.length > 0 && (
                    <div>
                      <div className="font-semibold text-white">Nichos Ideais Identificados</div>
                      <p className="mt-1 text-[#9499AB]">{docResult.target_niches.join(' · ')}</p>
                    </div>
                  )}

                  {docResult.answer && (
                    <div className="border-t border-white/[0.07] pt-3">
                      <div className="font-semibold text-white">Resposta &amp; Recomendação</div>
                      <p className="mt-1 whitespace-pre-wrap leading-relaxed text-[#E4E6EE]">{docResult.answer}</p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="liquid-well flex h-full min-h-[220px] items-center justify-center rounded-xl p-6 text-center text-xs text-[#64697B]">
                  Envie sua proposta comercial, apresentação ou planilha para extrair o pitch e os argumentos-chave.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 5. WhatsApp Voice Note Transcription */}
      {subView === 'audio' && (
        <div className="surface-card space-y-5 rounded-2xl p-6">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Transcritor de Áudios do WhatsApp
            </h2>
            <p className="mt-0.5 text-xs text-[#9499AB]">
              Envie um áudio recebido de um cliente (.ogg, .mp3, .m4a, .wav, .webm) ou grave pelo microfone para
              transcrever e gerar uma resposta pronta para o WhatsApp.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-5">
              <div className="grid grid-cols-2 gap-2">
                <label className="liquid-btn-glass flex cursor-pointer items-center justify-center gap-2 rounded-xl px-3 py-3 text-xs font-medium text-white">
                  <Upload className="h-4 w-4 text-indigo-400" aria-hidden="true" />
                  Enviar Áudio
                  <input
                    type="file"
                    accept="audio/*,.ogg,.opus,.mp3,.m4a,.wav,.webm"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setAudioFile(f);
                    }}
                    className="hidden"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => void handleToggleRecording()}
                  className={`inline-flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-xs font-semibold transition active:scale-[0.98] ${
                    recording
                      ? 'border border-rose-400/50 bg-rose-600/90 text-white shadow-[0_0_20px_rgba(244,63,94,0.45)] hover:bg-rose-500'
                      : 'liquid-btn-glass text-white'
                  }`}
                >
                  {recording ? (
                    <>
                      <Square className="h-3.5 w-3.5" aria-hidden="true" />
                      Parar Gravação
                    </>
                  ) : (
                    <>
                      <Mic className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                      Gravar Mic
                    </>
                  )}
                </button>
              </div>

              {audioFile && (
                <div className="liquid-well rounded-xl px-3 py-2 text-xs text-[#9499AB]">
                  Arquivo: <span className="text-white">{audioFile.name}</span>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs text-[#9499AB]">Contexto do lead (opcional)</label>
                <input
                  type="text"
                  value={audioLeadCtx}
                  onChange={(e) => setAudioLeadCtx(e.target.value)}
                  placeholder="Ex.: Clínica odontológica sem site em Campinas"
                  className="liquid-well w-full rounded-xl px-3 py-2 text-xs text-[#F4F5F8] placeholder-[#64697B] focus:outline-none"
                />
              </div>

              <button
                type="button"
                disabled={!audioFile || audioLoading || recording}
                onClick={() => audioFile && void transcribeBlobOrFile(audioFile)}
                className="liquid-btn-primary inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold disabled:opacity-50"
              >
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                {audioLoading ? 'Transcrevendo áudio...' : 'Transcrever e Sugerir Resposta'}
              </button>

              {audioError && (
                <div className="animate-panel-in rounded-xl border border-rose-400/35 bg-rose-950/35 px-3.5 py-2.5 text-xs text-rose-200">
                  {audioError}
                </div>
              )}
            </div>

            <div className="lg:col-span-7">
              {audioResult ? (
                <div className="liquid-well animate-panel-in space-y-4 rounded-xl p-5 text-xs">
                  <div>
                    <div className="font-semibold text-white">Transcrição do Áudio</div>
                    <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-[#E4E6EE]">
                      {audioResult.transcript}
                    </p>
                  </div>

                  {audioResult.suggested_reply && (
                    <div className="space-y-2 border-t border-white/[0.07] pt-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-emerald-300">Resposta Sugerida para WhatsApp</span>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(audioResult.suggested_reply!);
                              setCopiedReply(true);
                              setTimeout(() => setCopiedReply(false), 1600);
                            } catch {
                              // ignore
                            }
                          }}
                          className="liquid-btn-glass inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-white"
                        >
                          {copiedReply ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                              Copiado
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" aria-hidden="true" />
                              Copiar Resposta
                            </>
                          )}
                        </button>
                      </div>
                      <p className="whitespace-pre-wrap leading-relaxed text-white">{audioResult.suggested_reply}</p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="liquid-well flex h-full min-h-[220px] items-center justify-center rounded-xl p-6 text-center text-xs text-[#64697B]">
                  Envie um áudio recebido no WhatsApp ou clique em Gravar Mic para obter transcrição instantânea e
                  sugestão de resposta.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
