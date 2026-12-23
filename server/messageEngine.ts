import { humanizeOsmCategory } from './extractor.ts';
import { generateCopilotJsonWithGemini } from './geminiAi.ts';

export const DEFAULT_OFFER_PITCH =
  'ajudar negócios locais a atrair mais clientes com presença digital profissional e captação pelo WhatsApp';

const SPINTAX_GREETINGS = [
  'Olá, pessoal da {company}!',
  'Oi, equipe da {company}, tudo bem?',
  'Olá! Tudo bem por aí na {company}?',
  'Oi! Vi a {company} aqui em {city} e resolvi mandar um oi rápido.',
];

const SPINTAX_NAMED_GREETINGS = [
  'Olá, {contact_first_name}! Tudo bem? Vi a {company} aqui em {city}.',
  'Oi, {contact_first_name}, tudo certo por aí na {company}?',
  '{time_greeting}, {contact_first_name}! Encontrei a {company} em {city} e resolvi chamar rápido.',
];

const SPINTAX_HOOKS: Record<string, string[]> = {
  sem_site: [
    'Notei pesquisando {category} em {city} que vocês ainda não têm um site próprio cadastrado no mapa.',
    'Estava olhando referências de {category} em {city} e vi que a {company} ainda não possui website próprio.',
    'Encontrei a {company} buscando por {category} em {city} e reparei que vocês ainda não têm uma página própria na web.',
  ],
  apenas_agregador: [
    'Vi que hoje o link principal da {company} vai direto para rede social/agregador, sem um site próprio para captar quem pesquisa no Google.',
    'Notei que vocês usam apenas rede social/agregador como endereço principal em {city}, o que acaba fazendo perder buscas diretas no Google.',
  ],
  site_fora_do_ar: [
    'Tentei acessar o site cadastrado da {company} agora há pouco e ele apareceu fora do ar.',
    'Reparei que o domínio cadastrado da {company} em {city} não está abrindo no momento — isso costuma fazer clientes desistirem antes de chamar.',
  ],
  site_irrelevante: [
    'Tentei abrir o site da {company} agora há pouco e ele apareceu como página em construção/estacionada, sem informações para o cliente.',
    'Reparei que o domínio da {company} em {city} já está registrado, mas hoje não exibe uma página profissional ativa para quem busca no Google.',
    'Vi o endereço web da {company} e notei que ele está abrindo uma página temporária/vazia — dá para transformar isso rápido em um canal de clientes.',
  ],
  site_sem_ssl: [
    "Acessando o site da {company}, notei que ele está sem cadeado de segurança (HTTPS/SSL), o que faz o navegador exibir alerta de 'não seguro'.",
    'Vi o site da {company} em {city} e percebi que ele ainda abre sem certificado HTTPS/SSL, o que derruba a confiança de quem chega pelo Google.',
  ],
  site_desatualizado: [
    'Acessando o site da {company} em {city}, notei que ele já apresenta sinais de layout antigo e pouca adaptação para celular — hoje a maioria dos clientes busca pelo smartphone.',
    'Vi o site da {company} e percebi algumas oportunidades rápidas de modernização para gerar mais contatos direto no WhatsApp.',
  ],
  site_ok: [
    'Encontrei a {company} pesquisando por {category} em {city} e gostei bastante da presença de vocês.',
    'Vi o trabalho da {company} em {city} no segmento de {category} e quis compartilhar uma ideia rápida.',
  ],
};

const SPINTAX_CTAS = [
  'Trabalho com {offer}. Posso te mandar 2 ideias rápidas e sem compromisso para a {company}?',
  'Eu ajudo empresas locais com {offer}. Faz sentido eu te enviar um diagnóstico bem curto por aqui mesmo?',
  'Nosso foco é {offer}. Se tiver 2 minutinhos esta semana, posso te mostrar o que dá para melhorar rápido?',
];

const SPINTAX_FOLLOWUPS = [
  'Oi, equipe da {company}! Passando só para ver se conseguiram ver minha mensagem anterior. Se não for prioridade agora, sem problemas!',
  'Olá novamente! Só retomando meu recado sobre a presença digital da {company} em {city}. Faz sentido conversarmos rapidinho?',
  'Oi! Sei que a rotina aí na {company} é corrida. Quer que eu te mande um exemplo prático em 30 segundos?',
];

export interface GeneratedMessages {
  opening_message: string;
  followup_message: string;
  provider_used: string;
}

export function buildWhatsappLink(phoneE164: string | null | undefined, message: string): string | null {
  if (!phoneE164) return null;
  const digits = String(phoneE164).replace(/\D/g, '');
  if (
    digits.length < 10 ||
    digits.startsWith('0800') ||
    digits.startsWith('0300') ||
    digits.startsWith('4004') ||
    digits.startsWith('3003')
  ) {
    return null;
  }
  const encoded = encodeURIComponent((message || '').trim());
  return encoded ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/${digits}`;
}

function cleanField(val: unknown, fallback: string): string {
  if (val === null || val === undefined) return fallback;
  const text = String(val).trim();
  return text && text.toLowerCase() !== 'nan' ? text : fallback;
}

function extractContactFirstName(lead: Record<string, unknown>): string {
  const raw = lead.first_name || lead.contact_name || '';
  const text = cleanField(raw, '');
  if (!text) return '';
  const first = text.split(/\s+/)[0].replace(/[.,;:]+/g, '');
  return first.length >= 2 ? first.charAt(0).toUpperCase() + first.slice(1).toLowerCase() : '';
}

function timeAwareGreeting(now = new Date()): string {
  const hour = now.getHours();
  if (hour >= 5 && hour < 12) return 'Bom dia';
  if (hour >= 12 && hour < 18) return 'Boa tarde';
  return 'Olá';
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function formatTemplate(tpl: string, ctx: Record<string, string>): string {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => ctx[k] ?? '');
}

export function renderSpintaxMessages(
  lead: Record<string, unknown>,
  offerPitch = DEFAULT_OFFER_PITCH,
): GeneratedMessages {
  const company = cleanField(lead.company_name, 'sua empresa');
  const rawCategory = cleanField(lead.category, 'negócios locais');
  const category = humanizeOsmCategory(rawCategory);
  const city = cleanField(lead.city, 'sua região');
  const digitalStatus = cleanField(lead.digital_status, 'site_ok').toLowerCase();
  const offer = (offerPitch || DEFAULT_OFFER_PITCH).trim();
  const contactFirstName = extractContactFirstName(lead);
  const timeGreeting = timeAwareGreeting();

  const ctx = {
    company,
    category,
    city,
    offer,
    contact_first_name: contactFirstName,
    time_greeting: timeGreeting,
  };

  let greetingChoice: string;
  if (contactFirstName) {
    greetingChoice = formatTemplate(pickRandom(SPINTAX_NAMED_GREETINGS), ctx);
  } else {
    greetingChoice =
      Math.random() < 0.45
        ? `${timeGreeting}, equipe da ${company}! Tudo bem?`
        : formatTemplate(pickRandom(SPINTAX_GREETINGS), ctx);
  }

  const hooks = SPINTAX_HOOKS[digitalStatus] || SPINTAX_HOOKS.site_ok;
  const hookChoice = formatTemplate(pickRandom(hooks), ctx);
  const ctaChoice = formatTemplate(pickRandom(SPINTAX_CTAS), ctx);
  let followupChoice = formatTemplate(pickRandom(SPINTAX_FOLLOWUPS), ctx);
  if (contactFirstName) {
    followupChoice = followupChoice.replace(`equipe da ${company}`, contactFirstName);
  }

  return {
    opening_message: `${greetingChoice} ${hookChoice} ${ctaChoice}`.trim(),
    followup_message: followupChoice.trim(),
    provider_used: 'spintax',
  };
}

function buildLlmPrompt(lead: Record<string, unknown>, offerPitch: string): string {
  const company = cleanField(lead.company_name, 'Empresa');
  const category = humanizeOsmCategory(cleanField(lead.category, 'comércio local'));
  const city = cleanField(lead.city, 'cidade local');
  const address = cleanField(lead.full_address, '');
  const contactFirstName = extractContactFirstName(lead);
  const socialUrl = cleanField(lead.social_url, '');
  const diagnosis = cleanField(lead.commercial_diagnosis, 'Presença digital padrão.');
  const digitalStatus = cleanField(lead.digital_status, 'site_ok');
  const offer = (offerPitch || DEFAULT_OFFER_PITCH).trim();

  const extraLines: string[] = [];
  if (contactFirstName) extraLines.push(`- Contato / Sócio: ${contactFirstName}`);
  if (address) extraLines.push(`- Endereço/Bairro: ${address}`);
  if (socialUrl) extraLines.push(`- Rede social: ${socialUrl}`);
  const extraBlock = extraLines.length > 0 ? `\n${extraLines.join('\n')}` : '';

  return (
    'Você é um SDR brasileiro experiente em prospecção consultiva pelo WhatsApp. ' +
    'Escreva mensagens curtas, humanas, respeitosas e sem cara de spam para o negócio local abaixo.\n\n' +
    `- Empresa: ${company}\n` +
    `- Categoria: ${category}\n` +
    `- Cidade: ${city}${extraBlock}\n` +
    `- Status digital: ${digitalStatus}\n` +
    `- Diagnóstico: ${diagnosis}\n` +
    `- Oferta: ${offer}\n\n` +
    'Regras:\n' +
    "1. Responda APENAS em JSON válido com as chaves 'opening_message' e 'followup_message'.\n" +
    "2. 'opening_message': máximo 3 frases curtas (até 320 caracteres), mencionando o diagnóstico de forma natural e terminando com pergunta leve.\n" +
    "3. 'followup_message': mensagem curta de retomada após 48h de silêncio (máximo 2 frases, até 180 caracteres).\n" +
    '4. Não use emojis em excesso, não use jargão robótico e escreva em português do Brasil natural.'
  );
}

function parseLlmJson(rawText: string): [string, string] | null {
  if (!rawText) return null;
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  }

  let data: Record<string, unknown> | null = null;
  try {
    data = JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const match = /\{[\s\S]*\}/.exec(cleaned);
    if (!match) return null;
    try {
      data = JSON.parse(match[0]) as Record<string, unknown>;
    } catch {
      return null;
    }
  }

  const opening = String(data?.opening_message || '').trim();
  const followup = String(data?.followup_message || '').trim();
  return opening && followup ? [opening, followup] : null;
}

async function callGemini(prompt: string): Promise<[string, string] | null> {
  return generateCopilotJsonWithGemini(prompt);
}

async function callGroq(prompt: string, apiKey: string, model: string, timeoutMs: number): Promise<[string, string] | null> {
  const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      temperature: 0.7,
      response_format: { type: 'json_object' },
      messages: [{ role: 'user', content: prompt }],
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!resp.ok) return null;
  const json = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = json.choices?.[0]?.message?.content || '';
  return parseLlmJson(text);
}

async function callOllama(
  prompt: string,
  ollamaUrl: string,
  ollamaModel: string,
  timeoutMs: number,
): Promise<[string, string] | null> {
  const url = `${ollamaUrl.replace(/\/+$/, '')}/api/chat`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: ollamaModel,
      stream: false,
      format: 'json',
      messages: [{ role: 'user', content: prompt }],
      options: { temperature: 0.7 },
    }),
    signal: AbortSignal.timeout(Math.min(timeoutMs, 5000)),
  });
  if (!resp.ok) return null;
  const json = (await resp.json()) as { message?: { content?: string } };
  return parseLlmJson(json.message?.content || '');
}

export async function generateOutreachMessages(options: {
  lead: Record<string, unknown>;
  offerPitch?: string;
  provider?: string;
  geminiApiKey?: string | null;
  geminiModel?: string;
  groqApiKey?: string | null;
  groqModel?: string;
  ollamaUrl?: string;
  ollamaModel?: string;
  timeoutMs?: number;
}): Promise<GeneratedMessages> {
  const {
    lead,
    offerPitch = DEFAULT_OFFER_PITCH,
    provider = 'auto',
    geminiApiKey = null,
    groqApiKey = null,
    groqModel = 'llama-3.3-70b-versatile',
    ollamaUrl = 'http://localhost:11434',
    ollamaModel = 'llama3.2',
    timeoutMs = 15000,
  } = options;

  const requested = (provider || 'auto').trim().toLowerCase();
  if (requested === 'spintax') {
    return renderSpintaxMessages(lead, offerPitch);
  }

  const prompt = buildLlmPrompt(lead, offerPitch);
  const chain = requested === 'auto' ? ['gemini', 'groq', 'ollama'] : [requested];

  for (const candidate of chain) {
    try {
      let parsed: [string, string] | null = null;
      if (candidate === 'gemini' && (geminiApiKey || process.env.GEMINI_API_KEY)) {
        parsed = await callGemini(prompt);
      } else if (candidate === 'groq' && groqApiKey) {
        parsed = await callGroq(prompt, groqApiKey, groqModel, timeoutMs);
      } else if (candidate === 'ollama' && ollamaUrl) {
        parsed = await callOllama(prompt, ollamaUrl, ollamaModel, timeoutMs);
      }
      if (parsed) {
        return {
          opening_message: parsed[0],
          followup_message: parsed[1],
          provider_used: candidate,
        };
      }
    } catch {
      continue;
    }
  }

  return renderSpintaxMessages(lead, offerPitch);
}
