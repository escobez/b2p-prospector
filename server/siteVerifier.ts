import dns from 'node:dns/promises';
import net from 'node:net';
import * as cheerio from 'cheerio';
import { parse as parseTld } from 'tldts';
import { IGNORED_DOMAINS } from './config.ts';
import { analyzeHtmlRelevance, isSocialOrDirectoryUrl } from './siteScraper.ts';

const MAX_HTML_BYTES = 256 * 1024;
const MAX_REDIRECTS = 5;
const REQUEST_TIMEOUT_MS = 8000;

export interface SiteAuditResult {
  input_url: string;
  checked_url: string;
  final_url: string | null;
  domain: string | null;
  is_reachable: boolean;
  http_status: number | null;
  response_time_ms: number;
  https_supported: boolean;
  http_only: boolean;
  redirected_to_social: boolean;
  redirect_count: number;
  page_title: string;
  site_health: 'no_website' | 'online_relevant' | 'irrelevant_content' | 'redirected_social' | 'offline';
  digital_status:
    | 'sem_site'
    | 'apenas_agregador'
    | 'site_fora_do_ar'
    | 'site_irrelevante'
    | 'site_sem_ssl'
    | 'site_desatualizado'
    | 'site_ok';
  is_outdated: boolean;
  has_mobile_viewport: boolean;
  copyright_year: number | null;
  last_modified: string | null;
  outdated_signals: string[];
  site_details: string;
  summary: string;
  error_detail: string | null;
  checked_at: string;
}

class BlockedTargetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BlockedTargetError';
  }
}

class DnsResolutionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DnsResolutionError';
  }
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return true;
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isBlockedIp(ip: string): boolean {
  const cleaned = ip.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!cleaned) return true;

  const v4Mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(cleaned);
  if (v4Mapped) {
    return isBlockedIpv4(v4Mapped[1]);
  }

  const v4MappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(cleaned);
  if (v4MappedHex) {
    const hi = parseInt(v4MappedHex[1], 16);
    const lo = parseInt(v4MappedHex[2], 16);
    const reconstructed = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    return isBlockedIpv4(reconstructed);
  }

  const version = net.isIP(cleaned);
  if (version === 4) {
    return isBlockedIpv4(cleaned);
  }
  if (version === 6) {
    if (cleaned === '::' || cleaned === '::1') return true;
    if (cleaned.startsWith('fc') || cleaned.startsWith('fd')) return true; // unique local
    if (/^fe[89ab]/i.test(cleaned)) return true; // link-local
    if (cleaned.startsWith('ff')) return true; // multicast
    return false;
  }
  return true;
}

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === 'metadata'
  ) {
    return true;
  }
  if (net.isIP(host) !== 0) {
    return isBlockedIp(host);
  }
  if (!host.includes('.')) {
    return true;
  }
  return false;
}

export async function assertPublicTarget(urlObj: URL): Promise<void> {
  if (urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:') {
    throw new BlockedTargetError('Apenas endereços HTTP ou HTTPS são permitidos.');
  }

  const hostname = urlObj.hostname.replace(/^\[|\]$/g, '');
  if (isBlockedHostname(hostname)) {
    throw new BlockedTargetError('Endereços locais ou privados não podem ser verificados.');
  }

  if (net.isIP(hostname) !== 0) {
    if (isBlockedIp(hostname)) {
      throw new BlockedTargetError('IP privado ou reservado bloqueado.');
    }
    return;
  }

  let records: Array<{ address: string }>;
  try {
    records = await dns.lookup(hostname, { all: true });
  } catch {
    throw new DnsResolutionError(`Domínio "${hostname}" não encontrado no DNS.`);
  }

  if (!records.length) {
    throw new DnsResolutionError(`Domínio "${hostname}" sem registro DNS ativo.`);
  }

  for (const rec of records) {
    if (isBlockedIp(rec.address)) {
      throw new BlockedTargetError('O domínio aponta para um endereço de rede privado ou restrito.');
    }
  }
}

async function readLimitedHtml(response: Response): Promise<string> {
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType && !contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
    await response.body?.cancel().catch(() => {});
    return '';
  }

  if (!response.body) {
    return (await response.text()).slice(0, MAX_HTML_BYTES);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.byteLength;
      if (total >= MAX_HTML_BYTES) {
        await reader.cancel().catch(() => {});
        break;
      }
    }
  }

  const merged = new Uint8Array(Math.min(total, MAX_HTML_BYTES));
  let offset = 0;
  for (const chunk of chunks) {
    const remaining = merged.byteLength - offset;
    if (remaining <= 0) break;
    const slice = chunk.byteLength > remaining ? chunk.subarray(0, remaining) : chunk;
    merged.set(slice, offset);
    offset += slice.byteLength;
  }

  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

export async function safeFetchWithRedirects(
  startUrl: string,
  timeoutMs = REQUEST_TIMEOUT_MS,
  options: { method?: 'GET' | 'HEAD'; userAgent?: string } = {},
): Promise<{ response: Response; finalUrl: string; redirectCount: number }> {
  let currentUrl = startUrl;
  let redirectCount = 0;
  const method = options.method ?? 'GET';
  const headers = {
    'User-Agent': options.userAgent || 'Mozilla/5.0 (compatible; VerticeB2BVerifier/2.1)',
    Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
  };

  while (redirectCount <= MAX_REDIRECTS) {
    const parsed = new URL(currentUrl);
    await assertPublicTarget(parsed);

    const response = await fetch(parsed.toString(), {
      method,
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      await response.body?.cancel().catch(() => {});
      if (!location) {
        return { response, finalUrl: parsed.toString(), redirectCount };
      }
      const nextUrl = new URL(location, parsed).toString();
      currentUrl = nextUrl;
      redirectCount += 1;
      continue;
    }

    return { response, finalUrl: parsed.toString(), redirectCount };
  }

  throw new Error('Limite de redirecionamentos excedido.');
}

function detectOutdatedSignals(
  html: string,
  finalUrl: string,
  lastModifiedHeader: string | null,
): {
  isOutdated: boolean;
  hasMobileViewport: boolean;
  copyrightYear: number | null;
  lastModified: string | null;
  signals: string[];
  pageTitle: string;
} {
  const signals: string[] = [];
  const currentYear = new Date().getFullYear();

  if (!html || !html.trim()) {
    return {
      isOutdated: false,
      hasMobileViewport: false,
      copyrightYear: null,
      lastModified: lastModifiedHeader,
      signals: [],
      pageTitle: '',
    };
  }

  const $ = cheerio.load(html);
  const pageTitle = $('title').first().text().replace(/\s+/g, ' ').trim().slice(0, 120);

  const viewportMeta = $('meta[name="viewport" i]').attr('content') || '';
  const hasMobileViewport = viewportMeta.trim().length > 0;
  if (!hasMobileViewport) {
    signals.push('Sem meta viewport mobile (layout possivelmente não responsivo)');
  }

  const bodyText = $('body').text().replace(/\s+/g, ' ');
  const footerText = $('footer').text().replace(/\s+/g, ' ');
  const searchSource = `${footerText} ${bodyText.slice(-3000)}`;

  const copyrightRegex = /(?:©|copyright|todos os direitos reservados)[^0-9]{0,20}(?:(?:19\d{2}|20\d{2})\s*[-–/]\s*)?(19\d{2}|20\d{2})/gi;
  let latestCopyrightYear: number | null = null;
  let match: RegExpExecArray | null = copyrightRegex.exec(searchSource);
  while (match !== null) {
    const year = Number(match[1]);
    if (year >= 1995 && year <= currentYear) {
      if (latestCopyrightYear === null || year > latestCopyrightYear) {
        latestCopyrightYear = year;
      }
    }
    match = copyrightRegex.exec(searchSource);
  }

  if (latestCopyrightYear !== null && currentYear - latestCopyrightYear >= 2) {
    signals.push(`Copyright desatualizado detectado (${latestCopyrightYear})`);
  }

  if ($('frameset, frame, marquee, center, font').length > 0) {
    signals.push('Tags HTML legadas detectadas (frameset/marquee/font)');
  }

  const htmlLower = html.toLowerCase();
  if (htmlLower.includes('.swf') || htmlLower.includes('application/x-shockwave-flash')) {
    signals.push('Referência a Adobe Flash (.swf) descontinuado');
  }

  if (/jquery[-./]1\.\d+/i.test(html)) {
    signals.push('Versão antiga do jQuery (1.x) carregada');
  }

  if (finalUrl.toLowerCase().startsWith('https://')) {
    let mixedCount = 0;
    $('script[src^="http://"], link[rel="stylesheet"][href^="http://"]').each(() => {
      mixedCount += 1;
    });
    if (mixedCount > 0) {
      signals.push(`Recursos mistos via HTTP inseguro em página HTTPS (${mixedCount})`);
    }
  }

  let normalizedLastModified: string | null = null;
  if (lastModifiedHeader) {
    const parsedDate = new Date(lastModifiedHeader);
    if (!Number.isNaN(parsedDate.getTime())) {
      normalizedLastModified = parsedDate.toISOString().slice(0, 10);
      if (currentYear - parsedDate.getFullYear() >= 2) {
        signals.push(`Última modificação do servidor em ${parsedDate.getFullYear()}`);
      }
    }
  }

  const hasHardOutdatedSignal =
    !hasMobileViewport ||
    (latestCopyrightYear !== null && currentYear - latestCopyrightYear >= 2) ||
    signals.some(
      (s) =>
        s.includes('legadas') ||
        s.includes('Flash') ||
        s.includes('jQuery') ||
        s.includes('Última modificação'),
    );

  return {
    isOutdated: hasHardOutdatedSignal,
    hasMobileViewport,
    copyrightYear: latestCopyrightYear,
    lastModified: normalizedLastModified,
    signals,
    pageTitle,
  };
}

function describeNetworkError(err: unknown): string {
  if (err instanceof DnsResolutionError) return err.message;
  if (err instanceof BlockedTargetError) return err.message;
  if (err instanceof Error) {
    const msg = `${err.name} ${err.message} ${String((err as { cause?: unknown }).cause ?? '')}`.toLowerCase();
    if (msg.includes('abort') || msg.includes('timeout')) {
      return 'Tempo limite excedido (site não respondeu em 8s).';
    }
    if (msg.includes('cert') || msg.includes('tls') || msg.includes('ssl')) {
      return 'Erro de certificado SSL/TLS (certificado inválido ou expirado).';
    }
    if (msg.includes('enotfound') || msg.includes('eai_again') || msg.includes('getaddrinfo')) {
      return 'Domínio não encontrado no DNS.';
    }
    if (msg.includes('econnrefused')) {
      return 'Conexão recusada pelo servidor.';
    }
    if (msg.includes('econnreset') || msg.includes('socket')) {
      return 'Conexão encerrada inesperadamente pelo servidor.';
    }
    return err.message.slice(0, 180);
  }
  return 'Falha de conexão ao tentar acessar o site.';
}

export async function verifyWebsiteUrl(rawInput: string): Promise<SiteAuditResult> {
  const checkedAt = new Date().toISOString();
  const trimmed = String(rawInput || '').trim();

  if (!trimmed) {
    return {
      input_url: '',
      checked_url: '',
      final_url: null,
      domain: null,
      is_reachable: false,
      http_status: null,
      response_time_ms: 0,
      https_supported: false,
      http_only: false,
      redirected_to_social: false,
      redirect_count: 0,
      page_title: '',
      site_health: 'no_website',
      digital_status: 'sem_site',
      is_outdated: false,
      has_mobile_viewport: false,
      copyright_year: null,
      last_modified: null,
      outdated_signals: [],
      site_details: 'Nenhum website informado',
      summary: 'Cliente sem website cadastrado — alta oportunidade para apresentar criação de site profissional.',
      error_detail: null,
      checked_at: checkedAt,
    };
  }

  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed);
  const candidateUrl = hasExplicitScheme ? trimmed : `https://${trimmed}`;

  let parsedInput: URL;
  try {
    parsedInput = new URL(candidateUrl);
  } catch {
    throw new BlockedTargetError('Formato de URL inválido. Informe um domínio ou link válido (ex.: empresa.com.br).');
  }

  if (parsedInput.protocol !== 'http:' && parsedInput.protocol !== 'https:') {
    throw new BlockedTargetError('Apenas URLs com protocolo http:// ou https:// são permitidas.');
  }

  const parsedTld = parseTld(parsedInput.toString());
  const rootDomain = parsedTld.domain || parsedInput.hostname;

  try {
    await assertPublicTarget(parsedInput);
  } catch (err) {
    if (err instanceof DnsResolutionError) {
      return {
        input_url: trimmed,
        checked_url: parsedInput.toString(),
        final_url: null,
        domain: rootDomain,
        is_reachable: false,
        http_status: null,
        response_time_ms: 0,
        https_supported: false,
        http_only: false,
        redirected_to_social: false,
        redirect_count: 0,
        page_title: '',
        site_health: 'offline',
        digital_status: 'site_fora_do_ar',
        is_outdated: false,
        has_mobile_viewport: false,
        copyright_year: null,
        last_modified: null,
        outdated_signals: [],
        site_details: err.message,
        summary: `Site inacessível ou inexistente: ${err.message}`,
        error_detail: err.message,
        checked_at: checkedAt,
      };
    }
    throw err;
  }

  const httpsUrl = new URL(parsedInput.toString());
  httpsUrl.protocol = 'https:';
  const httpUrl = new URL(parsedInput.toString());
  httpUrl.protocol = 'http:';

  const startedAt = Date.now();
  let response: Response | null = null;
  let finalUrl: string | null = null;
  let redirectCount = 0;
  let httpsSupported = false;
  let httpsError: string | null = null;
  let httpError: string | null = null;

  // Step 1: Always test HTTPS first to confirm real SSL support
  try {
    const res = await safeFetchWithRedirects(httpsUrl.toString());
    response = res.response;
    finalUrl = res.finalUrl;
    redirectCount = res.redirectCount;
    httpsSupported = finalUrl.toLowerCase().startsWith('https://');
  } catch (err) {
    if (err instanceof BlockedTargetError) throw err;
    httpsError = describeNetworkError(err);
  }

  // Step 2: Fallback to HTTP if HTTPS failed (or returned >= 500)
  if (!response || response.status >= 500) {
    if (response) {
      await response.body?.cancel().catch(() => {});
    }
    try {
      const httpRes = await safeFetchWithRedirects(httpUrl.toString());
      response = httpRes.response;
      finalUrl = httpRes.finalUrl;
      redirectCount = httpRes.redirectCount;
      httpsSupported = finalUrl.toLowerCase().startsWith('https://');
    } catch (err) {
      if (err instanceof BlockedTargetError) throw err;
      httpError = describeNetworkError(err);
    }
  }

  const responseTimeMs = Date.now() - startedAt;

  if (!response || !finalUrl) {
    const errMsg = httpsError || httpError || 'Domínio inacessível ou fora do ar.';
    return {
      input_url: trimmed,
      checked_url: httpsUrl.toString(),
      final_url: null,
      domain: rootDomain,
      is_reachable: false,
      http_status: null,
      response_time_ms: responseTimeMs,
      https_supported: false,
      http_only: false,
      redirected_to_social: false,
      redirect_count: 0,
      page_title: '',
      site_health: 'offline',
      digital_status: 'site_fora_do_ar',
      is_outdated: false,
      has_mobile_viewport: false,
      copyright_year: null,
      last_modified: null,
      outdated_signals: [],
      site_details: errMsg,
      summary: `Site inacessível ou fora do ar: ${errMsg}`,
      error_detail: errMsg,
      checked_at: checkedAt,
    };
  }

  const httpStatus = response.status;
  const lastModifiedHeader = response.headers.get('last-modified');
  const httpOnly = !httpsSupported;
  const redirectedToSocial =
    isSocialOrDirectoryUrl(trimmed, IGNORED_DOMAINS) || isSocialOrDirectoryUrl(finalUrl, IGNORED_DOMAINS);

  if (redirectedToSocial) {
    await response.body?.cancel().catch(() => {});
    return {
      input_url: trimmed,
      checked_url: httpsUrl.toString(),
      final_url: finalUrl,
      domain: rootDomain,
      is_reachable: httpStatus < 400,
      http_status: httpStatus,
      response_time_ms: responseTimeMs,
      https_supported: httpsSupported,
      http_only: httpOnly,
      redirected_to_social: true,
      redirect_count: redirectCount,
      page_title: '',
      site_health: 'redirected_social',
      digital_status: 'apenas_agregador',
      is_outdated: false,
      has_mobile_viewport: true,
      copyright_year: null,
      last_modified: null,
      outdated_signals: [],
      site_details: `Redireciona ou aponta para rede social/agregador (${finalUrl})`,
      summary: 'Usa apenas rede social ou agregador (ex.: Instagram/Linktree) no lugar de um site próprio.',
      error_detail: null,
      checked_at: checkedAt,
    };
  }

  if (httpStatus >= 400) {
    await response.body?.cancel().catch(() => {});
    const errMsg = `Servidor retornou HTTP ${httpStatus}`;
    return {
      input_url: trimmed,
      checked_url: httpsUrl.toString(),
      final_url: finalUrl,
      domain: rootDomain,
      is_reachable: false,
      http_status: httpStatus,
      response_time_ms: responseTimeMs,
      https_supported: httpsSupported,
      http_only: httpOnly,
      redirected_to_social: false,
      redirect_count: redirectCount,
      page_title: '',
      site_health: 'offline',
      digital_status: 'site_fora_do_ar',
      is_outdated: false,
      has_mobile_viewport: false,
      copyright_year: null,
      last_modified: null,
      outdated_signals: [],
      site_details: errMsg,
      summary: `Site retornou erro HTTP ${httpStatus} e não está funcionando normalmente.`,
      error_detail: errMsg,
      checked_at: checkedAt,
    };
  }

  const html = await readLimitedHtml(response);
  const [siteHealth, siteDetails] = analyzeHtmlRelevance(html, httpStatus);
  const outdated = detectOutdatedSignals(html, finalUrl, lastModifiedHeader);

  let digitalStatus: SiteAuditResult['digital_status'];
  let summary: string;

  if (siteHealth === 'irrelevant_content') {
    digitalStatus = 'site_irrelevante';
    summary = `Domínio responde (HTTP ${httpStatus}), mas exibe página em construção, estacionada ou sem conteúdo real.`;
  } else if (httpOnly) {
    digitalStatus = 'site_sem_ssl';
    summary = httpsError
      ? `Site funciona apenas em HTTP (sem HTTPS/SSL válido — ${httpsError})`
      : 'Site acessível apenas via HTTP, sem certificado HTTPS/SSL (exibe alerta de "Não seguro").';
  } else if (outdated.isOutdated) {
    digitalStatus = 'site_desatualizado';
    summary = `Site ativo com HTTPS, mas apresenta sinais de desatualização: ${outdated.signals.slice(0, 2).join('; ')}.`;
  } else {
    digitalStatus = 'site_ok';
    summary = `Site verificado e ativo com HTTPS (HTTP ${httpStatus}, ${responseTimeMs}ms).`;
  }

  return {
    input_url: trimmed,
    checked_url: httpsUrl.toString(),
    final_url: finalUrl,
    domain: rootDomain,
    is_reachable: true,
    http_status: httpStatus,
    response_time_ms: responseTimeMs,
    https_supported: httpsSupported,
    http_only: httpOnly,
    redirected_to_social: false,
    redirect_count: redirectCount,
    page_title: outdated.pageTitle,
    site_health: siteHealth,
    digital_status: digitalStatus,
    is_outdated: outdated.isOutdated,
    has_mobile_viewport: outdated.hasMobileViewport,
    copyright_year: outdated.copyrightYear,
    last_modified: outdated.lastModified,
    outdated_signals: outdated.signals,
    site_details: siteDetails,
    summary,
    error_detail: httpsError && httpOnly ? httpsError : null,
    checked_at: checkedAt,
  };
}
