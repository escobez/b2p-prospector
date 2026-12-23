# Vértice B2B — Prospecção Local, Diagnóstico Digital & Copiloto WhatsApp (`v2.1.0`)

Plataforma full-stack em **TypeScript (React + Vite + Express)** para prospecção B2B local e corporativa com diagnóstico real de websites, barra global de filtros avançados, Copiloto WhatsApp em Modo Seguro (anti-ban), Mini-CRM Kanban e Central de Inteligência Artificial.

---

## Principais Recursos

1. **Extração Multi-Modo (`server/extractor.ts`, `server/pipelineService.ts`)**
   - **Modo Local:** consulta **Overpass / OpenStreetMap** (100% gratuito, sem chave obrigatória) ou **Outscraper**, preservando empresas **com e sem site** (`sem_site`), coordenadas, redes sociais e telefones normalizados em E.164 brasileiro.
   - **Modo Corporativo:** foca em empresas com domínio ativo e validação de e-mail via registro DNS MX (ou MillionVerifier).
2. **Diagnóstico Técnico & Verificador Ao Vivo (`server/siteVerifier.ts`, `server/siteScraper.ts`, `server/diagnostics.ts`)**
   - Classifica leads em 7 status objetivos: `sem_site`, `apenas_agregador`, `site_fora_do_ar`, `site_irrelevante`, `site_sem_ssl`, `site_desatualizado` e `site_ok`.
   - Calcula o **Score Comercial (0–100)** com base em canal WhatsApp, dor digital real, reputação e CNPJ/QSA (via BrasilAPI).
   - Inclui modal de verificação em tempo real (DNS, HTTPS/SSL, viewport mobile, sinais de desatualização e atalhos para PageSpeed, SSL Labs e Wayback Machine).
3. **Filtros Avançados Globais no Workspace (`client/components/WorkspaceFilterBar.tsx`)**
   - Filtro sincronizado entre todas as abas (Extração, Copiloto, Mini-CRM, Retomar Hoje, Métricas e Central IA) por busca rápida, múltiplos status do site, preset *Somente com dor digital*, faixa de score comercial (slider duplo + presets) e filtro de WhatsApp.
4. **Copiloto WhatsApp, Modo Seguro & Mini-CRM (`server/messageEngine.ts`, `server/safeMode.ts`, `server/crmStore.ts`)**
   - Geração de mensagens personalizadas em PT-BR com fallback automático (`Gemini → Groq → Ollama → Spintax`).
   - Trava anti-ban configurável (warm-up diário 10/20/40, janela comercial, cooldown entre envios e pausa automática de bloco).
   - Mini-CRM com deduplicação multi-chave, Kanban em 5 estágios, fila automática **Retomar Hoje** e métricas por nicho e cidade.
5. **Central IA (`server/geminiAi.ts`, `client/components/AiHubTab.tsx`)**
   - Consultor Comercial B2B multi-turno, pesquisa ao vivo com Google Search & Maps, Match Semântico de ICP, análise de propostas/documentos e transcrição de áudios do WhatsApp.

---

## Stack Tecnológica

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Vite 6
- **Backend:** Node.js, Express 4, Cheerio, `libphonenumber-js`, `tldts`, `xlsx`, `@google/genai`

---

## Como Executar Localmente

### 1. Instalar dependências

```bash
npm install
```

### 2. Configurar variáveis de ambiente (opcional)

```bash
cp .env.example .env
```

> **Sem `.env`**, a extração via Overpass/OSM, auditoria real de websites, enriquecimento CNPJ (BrasilAPI), validação DNS MX, exportação XLSX/CSV, Mini-CRM e Spintax funcionam gratuitamente. Configure `GEMINI_API_KEY` para habilitar os recursos de IA.

### 3. Iniciar em modo desenvolvimento

```bash
npm run dev
```

Acesse: **http://localhost:3000**

### 4. Build de produção e verificação de tipos

```bash
npm run lint
npm run build
NODE_ENV=production npm start
```
