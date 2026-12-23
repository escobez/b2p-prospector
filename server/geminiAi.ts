import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export class GeminiConfigError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 503) {
    super(message);
    this.name = 'GeminiConfigError';
    this.statusCode = statusCode;
  }
}

let cachedAi: GoogleGenAI | null = null;
let cachedDecisionsAi: GoogleGenAI | null = null;
let cachedKeyUsed: string | null = null;

function ensureApiKey(): string {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key) {
    throw new GeminiConfigError(
      'GEMINI_API_KEY não configurada no servidor. Configure a chave em Settings > Secrets.',
      503,
    );
  }
  return key;
}

export function getGeminiClient(): GoogleGenAI {
  const key = ensureApiKey();
  if (cachedKeyUsed !== key) {
    cachedAi = null;
    cachedDecisionsAi = null;
    cachedKeyUsed = key;
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAi;
}

export function getDecisionsClient(): GoogleGenAI {
  const key = ensureApiKey();
  if (cachedKeyUsed !== key) {
    cachedAi = null;
    cachedDecisionsAi = null;
    cachedKeyUsed = key;
  }
  if (!cachedDecisionsAi) {
    cachedDecisionsAi = new GoogleGenAI({
      apiKey: key,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedDecisionsAi;
}

export function extractGeminiErrorStatus(err: unknown): { status: number; message: string } {
  if (err instanceof GeminiConfigError) {
    return { status: err.statusCode, message: err.message };
  }
  const anyErr = err as { status?: number; code?: number; message?: string };
  const status =
    typeof anyErr?.status === 'number' && anyErr.status >= 400 && anyErr.status < 600
      ? anyErr.status
      : typeof anyErr?.code === 'number' && anyErr.code >= 400 && anyErr.code < 600
        ? anyErr.code
        : 500;
  const rawMessage = err instanceof Error ? err.message : 'Erro ao consultar a API Gemini.';
  if (status === 403 || rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
    return {
      status,
      message: 'Chave GEMINI_API_KEY inválida ou sem permissão. Verifique em Settings > Secrets.',
    };
  }
  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Limite de cota da API Gemini atingido. Tente novamente em instantes ou verifique o plano em Settings > Secrets.',
    };
  }
  return { status, message: rawMessage.slice(0, 320) };
}

// ---------------------------------------------------------------------------
// 1. Decisions API (gemini-decision-1): Calibrated B2B Lead Qualification
// ---------------------------------------------------------------------------

export interface LeadQualificationDecision {
  ready_to_prospect: {
    yes_probability: number;
    confidence: number;
    recommended: boolean;
  };
  best_angle: {
    angle_id: string;
    angle_label: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
  commercial_urgency: {
    score: number;
    normalized_pct: number;
    level_label: string;
    confidence: number;
  };
}

const ANGLE_LABELS: Record<string, string> = {
  novo_site: 'Criação de Site Profissional',
  migracao_rede_social: 'Sair apenas do Instagram/Linktree',
  ssl_seguranca: 'Correção de SSL/HTTPS & Confiança',
  redesign_modernizacao: 'Redesign / Recuperação de Site',
  otimizacao_conversao: 'Otimização de Conversão & WhatsApp',
  descartar: 'Baixa Prioridade / Descartar',
};

const URGENCY_CRITERIA = [
  'Muito baixo: empresa sem aderência clara, sem canal de contato útil ou já muito madura digitalmente.',
  'Baixo: pouca dor digital evidente ou canal de contato difícil.',
  'Moderado: existe oportunidade de melhoria, mas sem urgência imediata.',
  'Alto: dor digital clara (site sem SSL, desatualizado ou apenas rede social) e bom canal de contato.',
  'Crítico / Prioridade máxima: sem site ou site fora do ar/estacionado, nicho local aderente e WhatsApp disponível.',
];

export async function qualifyLeadWithDecisions(
  lead: Record<string, unknown>,
  offerPitch: string,
): Promise<LeadQualificationDecision> {
  const decisionsAi = getDecisionsClient();

  const compactLead = {
    company_name: lead.company_name || '',
    category: lead.category || '',
    city: lead.city || '',
    state: lead.state || '',
    digital_status: lead.digital_status || '',
    commercial_diagnosis: lead.commercial_diagnosis || '',
    site_details: lead.site_details || '',
    domain: lead.domain || '',
    raw_website: lead.raw_website || '',
    has_ssl: Boolean(lead.has_ssl),
    phone_type: lead.phone_type || '',
    has_whatsapp: Boolean(lead.whatsapp || lead.whatsapp_url),
    email: lead.email || '',
    cnpj: lead.cnpj || '',
    opportunity_score: lead.opportunity_score ?? lead.lead_score ?? 0,
  };

  const result = await decisionsAi.decisions.create({
    model: 'gemini-decision-1',
    input: [
      { type: 'text', text: `Dados do lead B2B:\n${JSON.stringify(compactLead)}\n` },
      { type: 'text', text: `Oferta comercial do vendedor: ${offerPitch.trim() || 'Criação e otimização de presença digital para negócios locais'}` },
    ],
    questions: {
      ready_to_prospect: {
        type: 'noul',
        instructions:
          'Esta empresa tem boa aderência à oferta comercial e vale a pena ser abordada agora pelo WhatsApp?',
        criteria: {
          true_description:
            'A empresa apresenta dor digital ou potencial comercial claro para a oferta e possui canal de contato viável.',
          false_description:
            'A empresa não tem aderência à oferta, já está bem resolvida sem gancho claro ou não tem forma viável de contato.',
        },
      },
      best_angle: {
        type: 'choice',
        instructions:
          'Qual é o melhor ângulo comercial principal para abordar este lead na primeira mensagem?',
        criteria: {
          novo_site: 'Empresa sem website próprio (sem_site).',
          migracao_rede_social: 'Empresa depende apenas de Instagram, Facebook ou Linktree (apenas_agregador).',
          ssl_seguranca: 'Empresa tem site ativo mas sem HTTPS/SSL (site_sem_ssl).',
          redesign_modernizacao: 'Site fora do ar, estacionado, em construção ou desatualizado (site_fora_do_ar, site_irrelevante, site_desatualizado).',
          otimizacao_conversao: 'Site ativo com HTTPS onde o foco é captar mais clientes e melhorar conversão no WhatsApp (site_ok).',
          descartar: 'Lead sem canal de contato ou irrelevante para a oferta.',
        },
      },
      commercial_urgency: {
        type: 'score',
        instructions:
          'Qual é o nível de urgência comercial e prioridade de prospecção deste lead considerando a oferta?',
        criteria: URGENCY_CRITERIA,
      },
    },
  });

  if (!result.answers) {
    throw new Error('A Decisions API não retornou respostas para este lead.');
  }

  const readyAns = result.answers.ready_to_prospect;
  const angleAns = result.answers.best_angle;
  const urgencyAns = result.answers.commercial_urgency;

  if (readyAns?.type !== 'noul' || angleAns?.type !== 'choice' || urgencyAns?.type !== 'score') {
    throw new Error('Formato inesperado na resposta da Decisions API.');
  }

  const topUrgencyEntry = Object.entries(urgencyAns.probabilities).sort(([, a], [, b]) => b - a)[0];
  const topUrgencyLabel = topUrgencyEntry ? urgencyAns.legend[topUrgencyEntry[0]] : URGENCY_CRITERIA[0];
  const normalizedPct = Math.round((urgencyAns.score / Math.max(1, URGENCY_CRITERIA.length - 1)) * 100);

  return {
    ready_to_prospect: {
      yes_probability: Math.round(readyAns.noul * 100),
      confidence: Math.round(readyAns.confidence * 100),
      recommended: readyAns.noul >= 0.55,
    },
    best_angle: {
      angle_id: angleAns.choice,
      angle_label: ANGLE_LABELS[angleAns.choice] || angleAns.choice,
      confidence: Math.round(angleAns.confidence * 100),
      probabilities: angleAns.probabilities,
    },
    commercial_urgency: {
      score: Math.round(urgencyAns.score * 100) / 100,
      normalized_pct: normalizedPct,
      level_label: topUrgencyLabel,
      confidence: Math.round(urgencyAns.confidence * 100),
    },
  };
}

// ---------------------------------------------------------------------------
// 2. Google Search Grounding (gemini-4-hydrogen + googleSearch)
// ---------------------------------------------------------------------------

export interface SearchIntelResult {
  summary_markdown: string;
  web_sources: Array<{ uri: string; title: string }>;
}

export async function searchCompanyIntel(query: string, context?: string): Promise<SearchIntelResult> {
  const ai = getGeminiClient();
  const prompt = [
    'Você é um analista de inteligência comercial B2B no Brasil.',
    'Pesquise informações atualizadas na web sobre a empresa ou consulta abaixo e entregue um dossiê objetivo em português do Brasil com:',
    '1. Site oficial e redes sociais encontradas (se houver)',
    '2. Presença digital, reputação/avaliações e posicionamento',
    '3. Pontos de dor ou oportunidades comerciais práticas para abordagem no WhatsApp',
    '4. Sugestão de gancho de abertura de 1 frase baseado no que foi encontrado',
    '',
    `Consulta: ${query}`,
    context ? `Contexto adicional do CRM: ${context}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      tools: [{ googleSearch: {} }],
    },
  });

  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const webSources: Array<{ uri: string; title: string }> = [];

  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (uri && /^https?:\/\//i.test(uri) && !seen.has(uri)) {
      seen.add(uri);
      webSources.push({ uri, title: title || uri });
    }
  }

  return {
    summary_markdown: (response.text || '').trim() || 'Nenhum dado encontrado na pesquisa.',
    web_sources: webSources,
  };
}

// ---------------------------------------------------------------------------
// 3. Google Maps Grounding (gemini-4-hydrogen + googleMaps)
// ---------------------------------------------------------------------------

export interface MapsPlaceLink {
  uri: string;
  title: string;
  review_snippets: Array<{ uri?: string; title?: string; text?: string }>;
}

export interface MapsDiscoverResult {
  summary_markdown: string;
  places: MapsPlaceLink[];
}

export async function discoverPlacesWithMaps(
  query: string,
  latLng?: { latitude: number; longitude: number } | null,
): Promise<MapsDiscoverResult> {
  const ai = getGeminiClient();

  const prompt = [
    'Você é um especialista em prospecção local B2B no Brasil.',
    'Com base no Google Maps, liste e analise os principais negócios locais encontrados para a busca abaixo, destacando localização, reputação e oportunidades de melhoria de presença digital.',
    `Busca: ${query}`,
  ].join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      tools: [{ googleMaps: {} }],
      ...(latLng
        ? {
            toolConfig: {
              retrievalConfig: {
                latLng: {
                  latitude: latLng.latitude,
                  longitude: latLng.longitude,
                },
              },
            },
          }
        : {}),
    },
  });

  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const places: MapsPlaceLink[] = [];

  for (const chunk of chunks) {
    const mapsObj = (chunk as {
      maps?: {
        uri?: string;
        title?: string;
        placeAnswerSources?: {
          reviewSnippets?: Array<{ uri?: string; title?: string; text?: string; snippet?: string }>;
        };
      };
    })?.maps;

    if (!mapsObj?.uri || !/^https?:\/\//i.test(mapsObj.uri)) continue;
    if (seen.has(mapsObj.uri)) continue;
    seen.add(mapsObj.uri);

    const rawSnippets = mapsObj.placeAnswerSources?.reviewSnippets ?? [];
    const snippets = rawSnippets
      .map((s) => ({
        uri: s.uri && /^https?:\/\//i.test(s.uri) ? s.uri : undefined,
        title: s.title || undefined,
        text: s.text || s.snippet || undefined,
      }))
      .filter((s) => s.uri || s.text);

    places.push({
      uri: mapsObj.uri,
      title: mapsObj.title || mapsObj.uri,
      review_snippets: snippets,
    });
  }

  return {
    summary_markdown: (response.text || '').trim() || 'Nenhum resultado retornado pelo Google Maps.',
    places,
  };
}

// ---------------------------------------------------------------------------
// 4. Semantic Search & ICP Match (gemini-embedding-2)
// ---------------------------------------------------------------------------

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export interface SemanticLeadInput {
  id: string;
  company_name: string;
  category?: string | null;
  city?: string | null;
  digital_status?: string | null;
  commercial_diagnosis?: string | null;
  site_details?: string | null;
  opportunity_score?: number;
}

export interface SemanticMatchRow {
  id: string;
  company_name: string;
  similarity_pct: number;
  category: string;
  city: string;
  digital_status: string;
}

export async function rankLeadsBySemanticMatch(
  query: string,
  leads: SemanticLeadInput[],
): Promise<SemanticMatchRow[]> {
  const ai = getGeminiClient();
  const capped = leads.slice(0, 60);
  if (capped.length === 0) return [];

  const texts = [
    query.trim(),
    ...capped.map((l) =>
      [
        l.company_name,
        l.category || '',
        l.city || '',
        l.digital_status || '',
        l.commercial_diagnosis || '',
        l.site_details || '',
      ]
        .filter(Boolean)
        .join(' | '),
    ),
  ];

  const embedRes = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    contents: texts,
  });

  const embeddings = embedRes.embeddings ?? [];
  const queryVec = embeddings[0]?.values;
  if (!queryVec || queryVec.length === 0) {
    throw new Error('Não foi possível gerar embeddings semânticos para a consulta.');
  }

  const ranked: SemanticMatchRow[] = capped.map((lead, idx) => {
    const vec = embeddings[idx + 1]?.values ?? [];
    const sim = cosineSimilarity(queryVec, vec);
    const pct = Math.max(0, Math.min(100, Math.round(sim * 100)));
    return {
      id: lead.id,
      company_name: lead.company_name,
      similarity_pct: pct,
      category: lead.category || '',
      city: lead.city || '',
      digital_status: lead.digital_status || '',
    };
  });

  return ranked.sort((a, b) => b.similarity_pct - a.similarity_pct);
}

// ---------------------------------------------------------------------------
// 5. Analyze Docs & Files (gemini-4-hydrogen multimodal inlineData)
// ---------------------------------------------------------------------------

export const ALLOWED_DOC_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
]);

export interface DocumentAnalysisResult {
  summary: string;
  suggested_pitch: string;
  key_points: string[];
  target_niches: string[];
  answer: string;
}

export async function analyzeBusinessDocument(options: {
  fileName: string;
  mimeType: string;
  base64Data: string;
  question?: string;
}): Promise<DocumentAnalysisResult> {
  const ai = getGeminiClient();

  if (!ALLOWED_DOC_MIME_TYPES.has(options.mimeType)) {
    throw new GeminiConfigError(
      'Tipo de arquivo não suportado. Envie PDF (.pdf), Word (.docx), Excel (.xlsx), PowerPoint (.pptx), CSV ou TXT.',
      400,
    );
  }

  const prompt = [
    `Analise o documento comercial "${options.fileName}" anexado e responda em português do Brasil.`,
    'Extraia um resumo claro, os pontos principais, nichos-alvo ideais e um pitch curto (1 frase) pronto para usar no Copiloto WhatsApp.',
    options.question?.trim()
      ? `Responda também especificamente à pergunta do usuário: "${options.question.trim()}"`
      : 'No campo "answer", entregue recomendações práticas de como usar este material em abordagens B2B.',
  ].join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: options.mimeType,
            data: options.base64Data,
          },
        },
        { text: prompt },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING, description: 'Resumo executivo do documento em português.' },
          suggested_pitch: {
            type: Type.STRING,
            description: 'Frase curta de oferta/pitch pronta para usar em abordagens B2B no WhatsApp.',
          },
          key_points: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Lista de 3 a 6 pontos-chave extraídos do documento.',
          },
          target_niches: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Nichos ou perfis de clientes ideais identificados no documento.',
          },
          answer: {
            type: Type.STRING,
            description: 'Resposta direta à pergunta do usuário baseada exclusivamente no documento.',
          },
        },
        required: ['summary', 'suggested_pitch', 'key_points', 'target_niches', 'answer'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<DocumentAnalysisResult>;
  return {
    summary: String(parsed.summary || '').trim(),
    suggested_pitch: String(parsed.suggested_pitch || '').trim(),
    key_points: Array.isArray(parsed.key_points) ? parsed.key_points.map(String) : [],
    target_niches: Array.isArray(parsed.target_niches) ? parsed.target_niches.map(String) : [],
    answer: String(parsed.answer || '').trim(),
  };
}

// ---------------------------------------------------------------------------
// 6. Audio Transcription (gemini-3.5-transcribe) + WhatsApp Reply Helper
// ---------------------------------------------------------------------------

export const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/ogg',
  'audio/opus',
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
  'audio/aac',
]);

export interface AudioTranscriptionResult {
  transcript: string;
  suggested_reply: string | null;
}

export async function transcribeWhatsappAudio(options: {
  mimeType: string;
  base64Data: string;
  offerPitch?: string;
  leadContext?: string;
  generateReply?: boolean;
}): Promise<AudioTranscriptionResult> {
  const ai = getGeminiClient();
  const normalizedMime = options.mimeType.split(';')[0].trim().toLowerCase();

  if (!ALLOWED_AUDIO_MIME_TYPES.has(normalizedMime)) {
    throw new GeminiConfigError(
      'Formato de áudio não suportado. Use OGG (WhatsApp), MP3, M4A, WAV ou WEBM.',
      400,
    );
  }

  const transcribeResp = await ai.models.generateContent({
    model: 'gemini-3.5-transcribe',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: normalizedMime === 'audio/m4a' ? 'audio/mp4' : normalizedMime,
            data: options.base64Data,
          },
        },
        { text: 'Transcreva este áudio fielmente em português do Brasil.' },
      ],
    },
  });

  const transcript = (transcribeResp.text || '').trim();
  let suggestedReply: string | null = null;

  if (options.generateReply && transcript) {
    const replyResp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [
        'Um cliente B2B respondeu via áudio no WhatsApp. Com base na transcrição abaixo, escreva uma resposta curta, natural, consultiva e sem pressão em português do Brasil (máximo 3 frases) para avançar a conversa.',
        options.offerPitch ? `Nossa oferta: ${options.offerPitch}` : '',
        options.leadContext ? `Contexto do lead: ${options.leadContext}` : '',
        `Transcrição do áudio do cliente: "${transcript}"`,
      ]
        .filter(Boolean)
        .join('\n'),
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    suggestedReply = (replyResp.text || '').trim() || null;
  }

  return {
    transcript,
    suggested_reply: suggestedReply,
  };
}

// ---------------------------------------------------------------------------
// 7. Multi-Turn B2B Sales Consultant Chatbot
// ---------------------------------------------------------------------------

export interface ChatTurnMessage {
  role: 'user' | 'model';
  text: string;
}

const ALLOWED_CHAT_MODELS = new Set(['gemini-4-hydrogen', 'gemini-3.5-flash-lite']);

export async function runSalesConsultantChat(options: {
  history: ChatTurnMessage[];
  message: string;
  model?: string;
  offerPitch?: string;
  workspaceSummary?: string;
}): Promise<{ reply: string; model_used: string }> {
  const ai = getGeminiClient();
  const chosenModel =
    options.model && ALLOWED_CHAT_MODELS.has(options.model) ? options.model : 'gemini-4-hydrogen';

  const systemInstruction = [
    'Você é o Consultor Comercial B2B do Vértice B2B, especialista em prospecção local, diagnóstico digital, vendas consultivas pelo WhatsApp, quebra de objeções e cadência anti-ban no mercado brasileiro.',
    'Responda sempre em português do Brasil, de forma prática, direta e acionável (scripts prontos para copiar, argumentos curtos e claros).',
    options.offerPitch ? `Oferta/Pitch atual do usuário: ${options.offerPitch}` : '',
    options.workspaceSummary ? `Resumo atual do funil no Workspace: ${options.workspaceSummary}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const formattedHistory = options.history
    .filter((m) => (m.role === 'user' || m.role === 'model') && typeof m.text === 'string' && m.text.trim())
    .slice(-20)
    .map((m) => ({
      role: m.role,
      parts: [{ text: m.text }],
    }));

  const chat = ai.chats.create({
    model: chosenModel,
    history: formattedHistory,
    config: {
      systemInstruction,
    },
  });

  const response = await chat.sendMessage({ message: options.message.trim() });
  return {
    reply: (response.text || '').trim() || 'Não consegui gerar uma resposta agora.',
    model_used: chosenModel,
  };
}

// ---------------------------------------------------------------------------
// 8. Copilot Outreach Message Generator via @google/genai (gemini-4-hydrogen)
// ---------------------------------------------------------------------------

export async function generateCopilotJsonWithGemini(prompt: string): Promise<[string, string] | null> {
  const ai = getGeminiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          opening_message: { type: Type.STRING },
          followup_message: { type: Type.STRING },
        },
        required: ['opening_message', 'followup_message'],
      },
    },
  });

  const text = (response.text || '').trim();
  if (!text) return null;
  const parsed = JSON.parse(text) as { opening_message?: string; followup_message?: string };
  const opening = String(parsed.opening_message || '').trim();
  const followup = String(parsed.followup_message || '').trim();
  return opening && followup ? [opening, followup] : null;
}
