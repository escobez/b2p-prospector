import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { APP_VERSION, getPipelineConfig, loadDefaultQueries } from './server/config.ts';
import { CRM_STATUSES, CRM_STATUS_LABELS, sharedCRM } from './server/crmStore.ts';
import {
  analyzeBusinessDocument,
  discoverPlacesWithMaps,
  extractGeminiErrorStatus,
  qualifyLeadWithDecisions,
  rankLeadsBySemanticMatch,
  runSalesConsultantChat,
  searchCompanyIntel,
  transcribeWhatsappAudio,
  type ChatTurnMessage,
  type SemanticLeadInput,
} from './server/geminiAi.ts';
import {
  buildWhatsappLink,
  DEFAULT_OFFER_PITCH,
  generateOutreachMessages,
} from './server/messageEngine.ts';
import { evaluateSafeMode, WARMUP_PRESETS } from './server/safeMode.ts';
import { verifyWebsiteUrl } from './server/siteVerifier.ts';
import type { LeadRecord } from './server/types.ts';

let pipelineServicePromise: Promise<typeof import('./server/pipelineService.ts')> | null = null;
function getPipelineService() {
  if (!pipelineServicePromise) {
    pipelineServicePromise = import('./server/pipelineService.ts');
  }
  return pipelineServicePromise;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  const sanitizeDownloadFilename = (raw: unknown, format: 'xlsx' | 'csv'): string => {
    const ext = format === 'csv' ? '.csv' : '.xlsx';
    const fallback = `leads_filtrados${ext}`;
    if (typeof raw !== 'string' || !raw.trim()) return fallback;
    const base = path
      .basename(raw.trim())
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .replace(/^\.+/, '')
      .slice(0, 120);
    if (!base) return fallback;
    return base.toLowerCase().endsWith(ext) ? base : `${base.replace(/\.[^.]+$/, '')}${ext}`;
  };

  app.get('/api/bootstrap', async (_req, res) => {
    try {
      const cfg = getPipelineConfig();
      const { savedExportsStore } = await getPipelineService();
      const exportsList = Array.from(savedExportsStore.values())
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((item) => ({ filename: item.filename, createdAt: item.createdAt, count: item.leads.length }));

      return res.json({
        version: APP_VERSION,
        defaultQueries: loadDefaultQueries(),
        defaultOfferPitch: DEFAULT_OFFER_PITCH,
        warmupPresets: WARMUP_PRESETS,
        crmStatuses: CRM_STATUSES,
        crmStatusLabels: CRM_STATUS_LABELS,
        hasOutscraperKey: Boolean(cfg.outscraperApiKey),
        availableProviders: {
          gemini: Boolean(cfg.geminiApiKey),
          groq: Boolean(cfg.groqApiKey),
        },
        savedExports: exportsList,
      });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao inicializar aplicação.' });
    }
  });

  app.post('/api/pipeline/run', async (req, res) => {
    try {
      const body = req.body as {
        queries?: string[];
        limitPerQuery?: number;
        outputFilename?: string;
        source?: string;
        skipLiveSiteCheck?: boolean;
        useCache?: boolean;
        allowCatchAll?: boolean;
        cacheTtlDays?: number;
        scrapeSiteContacts?: boolean;
        enableCnpjEnrichment?: boolean;
        mode?: 'local' | 'corporate';
        saveToCrm?: boolean;
        campaignName?: string;
      };

      const queries = Array.isArray(body.queries)
        ? body.queries
            .map((q) => String(q).trim())
            .filter(Boolean)
            .slice(0, 25)
        : [];
      if (queries.length === 0) {
        return res.status(400).json({ error: 'Informe pelo menos uma busca na barra lateral.' });
      }

      const rawLimit = Number(body.limitPerQuery ?? 20);
      const limitPerQuery = Number.isFinite(rawLimit) ? Math.max(1, Math.min(200, Math.trunc(rawLimit))) : 20;
      const rawTtl = Number(body.cacheTtlDays ?? 30);
      const cacheTtlDays = Number.isFinite(rawTtl) ? Math.max(0, Math.min(365, Math.trunc(rawTtl))) : 30;
      const safeOutputFilename = sanitizeDownloadFilename(body.outputFilename || 'leads_b2b_qualificados.xlsx', 'xlsx');

      const { executePipeline } = await getPipelineService();
      const result = await executePipeline({
        queries,
        limitPerQuery,
        outputFilename: safeOutputFilename,
        source: body.source || 'auto',
        skipLiveSiteCheck: Boolean(body.skipLiveSiteCheck),
        useCache: body.useCache ?? true,
        allowCatchAll: Boolean(body.allowCatchAll),
        cacheTtlDays,
        scrapeSiteContacts: body.scrapeSiteContacts ?? true,
        enableCnpjEnrichment: body.enableCnpjEnrichment ?? true,
        mode: body.mode === 'corporate' ? 'corporate' : 'local',
        saveToCrm: Boolean(body.saveToCrm),
        campaignName: typeof body.campaignName === 'string' ? body.campaignName.trim().slice(0, 120) || 'campanha_local' : 'campanha_local',
      });

      return res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido ao executar pipeline.';
      return res.status(500).json({ error: msg });
    }
  });

  app.get('/api/exports', async (_req, res) => {
    try {
      const { savedExportsStore } = await getPipelineService();
      const exportsList = Array.from(savedExportsStore.values())
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((item) => ({ filename: item.filename, createdAt: item.createdAt, count: item.leads.length }));
      return res.json({ exports: exportsList });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao listar planilhas.' });
    }
  });

  app.get('/api/exports/:filename', async (req, res) => {
    try {
      const { savedExportsStore } = await getPipelineService();
      const file = savedExportsStore.get(req.params.filename);
      if (!file) return res.status(404).json({ error: 'Planilha não encontrada.' });
      return res.json(file);
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao carregar planilha.' });
    }
  });

  app.post('/api/export/download', async (req, res) => {
    try {
      const body = req.body as { leads?: LeadRecord[]; format?: 'xlsx' | 'csv'; filename?: string };
      const leads = Array.isArray(body.leads) ? body.leads.slice(0, 5000) : [];
      const format = body.format === 'csv' ? 'csv' : 'xlsx';
      const filename = sanitizeDownloadFilename(body.filename, format);
      const { buildExportBuffer } = await getPipelineService();
      const buffer = buildExportBuffer(leads, format);
      res.setHeader(
        'Content-Type',
        format === 'csv' ? 'text/csv; charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.send(buffer);
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao gerar arquivo de exportação.' });
    }
  });

  app.get('/api/crm/leads', (req, res) => {
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;
    const search = typeof req.query.search === 'string' && req.query.search ? req.query.search : undefined;
    const onlyWhatsapp = req.query.onlyWhatsapp === 'true';
    const leads = sharedCRM.getLeads({ status, search, onlyWhatsapp });
    res.json({ leads });
  });

  app.post('/api/crm/upsert', (req, res) => {
    const body = req.body as { leads?: LeadRecord[]; campaignName?: string };
    const leads = Array.isArray(body.leads) ? body.leads.slice(0, 2000) : [];
    const campaignName = typeof body.campaignName === 'string' ? body.campaignName.trim().slice(0, 120) : 'geral';
    const stats = sharedCRM.upsertLeads(leads, campaignName || 'geral');
    res.json(stats);
  });

  app.patch('/api/crm/leads/:id/status', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID de lead inválido.' });
    }
    const body = req.body as { status?: string; notes?: string };
    if (!body.status) return res.status(400).json({ error: 'Status obrigatório.' });
    try {
      const notes = typeof body.notes === 'string' ? body.notes.slice(0, 2000) : undefined;
      const updated = sharedCRM.updateLeadStatus(id, body.status, notes);
      if (!updated) return res.status(404).json({ error: 'Lead não encontrado.' });
      return res.json({ lead: updated });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Status inválido.' });
    }
  });

  app.post('/api/crm/leads/:id/contacted', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID de lead inválido.' });
    }
    const body = req.body as {
      messageText?: string;
      providerUsed?: string;
      followupHours?: number;
      isFollowup?: boolean;
    };
    const cfg = getPipelineConfig();
    const rawHours = Number(body.followupHours ?? cfg.defaultFollowupHours);
    const followupHours = Number.isFinite(rawHours) ? Math.max(1, Math.min(720, rawHours)) : cfg.defaultFollowupHours;
    const updated = sharedCRM.markContacted({
      leadId: id,
      messageText: typeof body.messageText === 'string' ? body.messageText.slice(0, 4000) : '',
      providerUsed: typeof body.providerUsed === 'string' ? body.providerUsed.slice(0, 60) : 'spintax',
      followupHours,
      isFollowup: Boolean(body.isFollowup),
      maxFollowups: cfg.defaultMaxFollowups,
    });
    if (!updated) return res.status(404).json({ error: 'Lead não encontrado.' });
    return res.json({ lead: updated });
  });

  app.get('/api/copilot/queue', (req, res) => {
    const rawLimit = Number(req.query.limit ?? 50);
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(200, Math.trunc(rawLimit))) : 50;
    const leads = sharedCRM.getNextCopilotLeads(limit);
    res.json({ leads });
  });

  app.post('/api/copilot/safe-status', (req, res) => {
    const body = req.body as {
      warmup_level?: string;
      business_hours_start?: number;
      business_hours_end?: number;
      allow_saturday?: boolean;
      allow_sunday?: boolean;
      min_delay_seconds?: number;
      max_delay_seconds?: number;
    };
    const dailyStats = sharedCRM.getDailySendStats();
    const status = evaluateSafeMode(dailyStats.sent_today, dailyStats.last_sent_at, body);
    res.json(status);
  });

  app.post('/api/copilot/generate', async (req, res) => {
    try {
      const body = req.body as {
        leadId?: number;
        lead?: Record<string, unknown>;
        offerPitch?: string;
        provider?: string;
        saveToLead?: boolean;
      };
      const cfg = getPipelineConfig();
      const leadData = body.leadId ? sharedCRM.getLeadById(Number(body.leadId)) : body.lead;
      if (!leadData) return res.status(404).json({ error: 'Lead não encontrado.' });

      const generated = await generateOutreachMessages({
        lead: leadData as unknown as Record<string, unknown>,
        offerPitch: typeof body.offerPitch === 'string' ? body.offerPitch : DEFAULT_OFFER_PITCH,
        provider: typeof body.provider === 'string' ? body.provider : 'auto',
        geminiApiKey: cfg.geminiApiKey,
        geminiModel: cfg.geminiModel,
        groqApiKey: cfg.groqApiKey,
        groqModel: cfg.groqModel,
        ollamaUrl: cfg.ollamaUrl,
        ollamaModel: cfg.ollamaModel,
      });

      if (body.saveToLead && body.leadId) {
        sharedCRM.saveLeadMessages(Number(body.leadId), generated.opening_message, generated.followup_message);
      }

      const phoneE164 = (leadData as Record<string, unknown>).phone_e164 as string | null | undefined;
      const whatsappLink = buildWhatsappLink(phoneE164, generated.opening_message);
      return res.json({ ...generated, whatsapp_link: whatsappLink });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao gerar mensagem.' });
    }
  });

  app.get('/api/followups/due', (_req, res) => {
    const leads = sharedCRM.getLeadsDueForFollowup();
    res.json({ leads });
  });

  app.get('/api/metrics/niche', (_req, res) => {
    const metrics = sharedCRM.getNicheMetrics();
    res.json({ metrics });
  });

  app.post('/api/site/verify', async (req, res) => {
    try {
      const body = req.body as {
        url?: unknown;
        leadId?: unknown;
        updateCrm?: unknown;
      };
      const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
      if (rawUrl.length > 2048) {
        return res.status(400).json({ error: 'URL muito longa (máximo 2048 caracteres).' });
      }

      const audit = await verifyWebsiteUrl(rawUrl);

      let updatedLead = null;
      if (body.updateCrm && body.leadId !== undefined && body.leadId !== null) {
        const numericId = Number(body.leadId);
        if (Number.isInteger(numericId) && numericId > 0) {
          updatedLead = sharedCRM.updateLeadSiteAudit(numericId, {
            raw_website: audit.final_url || audit.checked_url || rawUrl,
            domain: audit.domain,
            has_ssl: audit.https_supported,
            site_health: audit.site_health,
            site_details: audit.site_details,
            digital_status: audit.digital_status,
            commercial_diagnosis: audit.summary,
          });
        }
      }

      return res.json({ audit, updatedLead });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha ao verificar o site.';
      const statusCode = err instanceof Error && err.name === 'BlockedTargetError' ? 400 : 500;
      return res.status(statusCode).json({ error: message });
    }
  });

  // --- Gemini AI Intelligence Suite (Server-side @google/genai) ---

  app.post('/api/ai/qualify-lead', async (req, res) => {
    try {
      const body = req.body as {
        leadId?: unknown;
        lead?: Record<string, unknown>;
        offerPitch?: unknown;
      };
      const leadData =
        body.leadId !== undefined && body.leadId !== null
          ? sharedCRM.getLeadById(Number(body.leadId))
          : body.lead;
      if (!leadData || typeof leadData !== 'object') {
        return res.status(400).json({ error: 'Lead obrigatório para qualificação.' });
      }
      const offerPitch = typeof body.offerPitch === 'string' ? body.offerPitch : DEFAULT_OFFER_PITCH;
      const decision = await qualifyLeadWithDecisions(leadData as unknown as Record<string, unknown>, offerPitch);
      return res.json({ decision });
    } catch (err) {
      const { status, message } = extractGeminiErrorStatus(err);
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/search-intel', async (req, res) => {
    try {
      const body = req.body as { query?: unknown; context?: unknown };
      const query = typeof body.query === 'string' ? body.query.trim() : '';
      if (!query || query.length > 500) {
        return res.status(400).json({ error: 'Informe uma empresa ou termo de pesquisa válido (até 500 caracteres).' });
      }
      const context = typeof body.context === 'string' ? body.context.slice(0, 1200) : undefined;
      const result = await searchCompanyIntel(query, context);
      return res.json(result);
    } catch (err) {
      const { status, message } = extractGeminiErrorStatus(err);
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/maps-discover', async (req, res) => {
    try {
      const body = req.body as {
        query?: unknown;
        latLng?: { latitude?: unknown; longitude?: unknown } | null;
      };
      const query = typeof body.query === 'string' ? body.query.trim() : '';
      if (!query || query.length > 500) {
        return res.status(400).json({ error: 'Informe nicho e cidade para busca no Google Maps.' });
      }
      let latLng: { latitude: number; longitude: number } | null = null;
      if (body.latLng && typeof body.latLng === 'object') {
        const lat = Number(body.latLng.latitude);
        const lng = Number(body.latLng.longitude);
        if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
          latLng = { latitude: lat, longitude: lng };
        }
      }
      const result = await discoverPlacesWithMaps(query, latLng);
      return res.json(result);
    } catch (err) {
      const { status, message } = extractGeminiErrorStatus(err);
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/semantic-match', async (req, res) => {
    try {
      const body = req.body as { query?: unknown; leads?: unknown };
      const query = typeof body.query === 'string' ? body.query.trim() : '';
      if (!query || query.length > 1000) {
        return res.status(400).json({ error: 'Informe um critério de busca semântica ou perfil ideal (ICP).' });
      }
      let leadsList: SemanticLeadInput[] = [];
      if (Array.isArray(body.leads) && body.leads.length > 0) {
        leadsList = body.leads.slice(0, 60).map((item, idx) => {
          const obj = (item || {}) as Record<string, unknown>;
          return {
            id: String(obj.id ?? obj.place_id ?? idx),
            company_name: String(obj.company_name || 'Sem nome'),
            category: typeof obj.category === 'string' ? obj.category : '',
            city: typeof obj.city === 'string' ? obj.city : '',
            digital_status: typeof obj.digital_status === 'string' ? obj.digital_status : '',
            commercial_diagnosis: typeof obj.commercial_diagnosis === 'string' ? obj.commercial_diagnosis : '',
            site_details: typeof obj.site_details === 'string' ? obj.site_details : '',
            opportunity_score: Number(obj.opportunity_score ?? obj.lead_score ?? 0),
          };
        });
      } else {
        leadsList = sharedCRM.getLeads().slice(0, 60).map((l) => ({
          id: String(l.id),
          company_name: l.company_name,
          category: l.category,
          city: l.city,
          digital_status: l.digital_status,
          commercial_diagnosis: l.commercial_diagnosis,
          site_details: l.site_details,
          opportunity_score: l.opportunity_score,
        }));
      }

      if (leadsList.length === 0) {
        return res.status(400).json({ error: 'Nenhum lead disponível na base ou no CRM para rankear.' });
      }

      const matches = await rankLeadsBySemanticMatch(query, leadsList);
      return res.json({ matches });
    } catch (err) {
      const { status, message } = extractGeminiErrorStatus(err);
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/analyze-doc', async (req, res) => {
    try {
      const body = req.body as {
        fileName?: unknown;
        mimeType?: unknown;
        base64Data?: unknown;
        question?: unknown;
      };
      const fileName = typeof body.fileName === 'string' ? body.fileName.trim().slice(0, 200) : 'documento';
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
      const base64Data = typeof body.base64Data === 'string' ? body.base64Data.trim() : '';
      const question = typeof body.question === 'string' ? body.question.trim().slice(0, 1000) : undefined;

      if (!mimeType || !base64Data) {
        return res.status(400).json({ error: 'Arquivo inválido ou vazio.' });
      }
      if (base64Data.length > 20 * 1024 * 1024) {
        return res.status(413).json({ error: 'Arquivo muito grande (máximo aproximado de 15MB).' });
      }

      const analysis = await analyzeBusinessDocument({ fileName, mimeType, base64Data, question });
      return res.json({ analysis });
    } catch (err) {
      const { status, message } = extractGeminiErrorStatus(err);
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/transcribe-audio', async (req, res) => {
    try {
      const body = req.body as {
        mimeType?: unknown;
        base64Data?: unknown;
        offerPitch?: unknown;
        leadContext?: unknown;
        generateReply?: unknown;
      };
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : '';
      const base64Data = typeof body.base64Data === 'string' ? body.base64Data.trim() : '';

      if (!mimeType || !base64Data) {
        return res.status(400).json({ error: 'Áudio inválido ou vazio.' });
      }
      if (base64Data.length > 20 * 1024 * 1024) {
        return res.status(413).json({ error: 'Áudio muito grande (máximo aproximado de 15MB).' });
      }

      const result = await transcribeWhatsappAudio({
        mimeType,
        base64Data,
        offerPitch: typeof body.offerPitch === 'string' ? body.offerPitch : undefined,
        leadContext: typeof body.leadContext === 'string' ? body.leadContext.slice(0, 600) : undefined,
        generateReply: body.generateReply !== false,
      });
      return res.json(result);
    } catch (err) {
      const { status, message } = extractGeminiErrorStatus(err);
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/chat', async (req, res) => {
    try {
      const body = req.body as {
        history?: unknown;
        message?: unknown;
        model?: unknown;
        offerPitch?: unknown;
        workspaceSummary?: unknown;
      };
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      if (!message || message.length > 4000) {
        return res.status(400).json({ error: 'Mensagem inválida ou vazia.' });
      }
      const history: ChatTurnMessage[] = Array.isArray(body.history)
        ? body.history
            .filter(
              (m): m is ChatTurnMessage =>
                Boolean(m) &&
                typeof m === 'object' &&
                ((m as ChatTurnMessage).role === 'user' || (m as ChatTurnMessage).role === 'model') &&
                typeof (m as ChatTurnMessage).text === 'string',
            )
            .slice(-20)
        : [];

      const result = await runSalesConsultantChat({
        history,
        message,
        model: typeof body.model === 'string' ? body.model : undefined,
        offerPitch: typeof body.offerPitch === 'string' ? body.offerPitch : undefined,
        workspaceSummary: typeof body.workspaceSummary === 'string' ? body.workspaceSummary.slice(0, 800) : undefined,
      });
      return res.json(result);
    } catch (err) {
      const { status, message } = extractGeminiErrorStatus(err);
      return res.status(status).json({ error: message });
    }
  });

  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    let viteMiddleware: express.RequestHandler | null = null;
    const viteInitPromise = createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    })
      .then((vite) => {
        viteMiddleware = vite.middlewares;
      })
      .catch((err) => {
        console.error('Failed to initialize Vite middleware:', err);
        process.exit(1);
      });

    app.use(async (req, res, next) => {
      if (!viteMiddleware) {
        await viteInitPromise;
      }
      return viteMiddleware!(req, res, next);
    });
  }

  app.listen(3000, '0.0.0.0', () => {
    console.log(`Prospector B2B Local v${APP_VERSION} running on http://0.0.0.0:3000`);
    void getPipelineService();
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
