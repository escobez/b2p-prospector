import * as cheerio from 'cheerio';
import { IGNORED_DOMAINS } from './config.ts';
import { safeFetchWithRedirects } from './siteVerifier.ts';
import type { SiteScrapeResult } from './types.ts';

const MAX_HTML_BYTES = 256 * 1024;
const EMAIL_REGEX = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g;
const CNPJ_REGEX = /\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g;
const WHATSAPP_REGEX =
  /(?:https?:\/\/(?:wa\.me\/|api\.whatsapp\.com\/send\?[^\s"'<>]*phone=|web\.whatsapp\.com\/send\?[^\s"'<>]*phone=)|whatsapp:\/\/send\?[^\s"'<>]*phone=)(\+?\d[\d\s-]{8,18})?/i;

export const SOCIAL_AND_DIRECTORY_DOMAINS = IGNORED_DOMAINS;

const IRRELEVANT_CONTENT_MARKERS: readonly string[] = [
  'domain for sale',
  'buy this domain',
  'this domain is for sale',
  'domínio à venda',
  'dominio a venda',
  'domínio registrado',
  'dominio registrado',
  'em construção',
  'em construcao',
  'site em construção',
  'site em construcao',
  'em manutenção',
  'em manutencao',
  'coming soon',
  'under construction',
  'apache2 ubuntu default page',
  'apache2 debian default page',
  'welcome to nginx',
  'iis windows server',
  'default web site page',
  'index of /',
  'sedoparking',
  'hugedomains',
  'afternic',
  'godaddy',
  'parked domain',
  'domain is parked',
  'account suspended',
  'conta suspensa',
  'temporariamente indisponível',
  'temporariamente indisponivel',
  'página não encontrada',
  'pagina nao encontrada',
  'page not found',
  '404 not found',
  '403 forbidden',
  'este site não está disponível',
  'este dominio esta estacionado',
  'hospedagem expirada',
];

const NOISY_EMAIL_DOMAINS = [
  'sentry.io',
  'wixpress.com',
  'example.com',
  'wordpress.org',
  'schema.org',
  'w3.org',
  'googleapis.com',
];
const NOISY_EMAIL_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.css', '.js'];
const CONTACT_PATH_HINTS = ['contato', 'fale-conosco', 'contact', 'sobre', 'quem-somos'];

export function isSocialOrDirectoryUrl(
  url: string | null | undefined,
  ignoredDomains: readonly string[] = SOCIAL_AND_DIRECTORY_DOMAINS,
): boolean {
  if (!url || typeof url !== 'string') return false;
  let cleaned = url.trim();
  if (!cleaned) return false;
  if (!/^https?:\/\//i.test(cleaned)) cleaned = `https://${cleaned}`;

  try {
    const parsed = new URL(cleaned);
    let host = parsed.hostname.toLowerCase();
    if (host.startsWith('www.')) host = host.slice(4);
    if (!host) return false;

    for (const dom of ignoredDomains) {
      const d = dom.toLowerCase().replace(/^\./, '');
      if (host === d || host.endsWith(`.${d}`)) return true;
    }

    if ((host === 'google.com' || host === 'google.com.br') && cleaned.toLowerCase().includes('/maps')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function extractTitleAndVisibleText(htmlText: string): { title: string; visibleText: string } {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(htmlText);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim().slice(0, 120) : '';
  const withoutScripts = htmlText.replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  const plain = withoutScripts.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return { title, visibleText: plain };
}

export function analyzeHtmlRelevance(
  htmlText: string,
  statusCode = 200,
): ['online_relevant' | 'irrelevant_content', string] {
  if (!htmlText || !htmlText.trim()) {
    return ['irrelevant_content', 'Página sem conteúdo HTML visível'];
  }

  const { title, visibleText } = extractTitleAndVisibleText(htmlText);
  const combinedLower = `${title} ${visibleText.slice(0, 2500)}`.toLowerCase();

  for (const marker of IRRELEVANT_CONTENT_MARKERS) {
    if (combinedLower.includes(marker)) {
      const reason = title
        ? `Conteúdo irrelevante/estacionado (${marker}) — ${title}`
        : `Conteúdo irrelevante/estacionado (${marker})`;
      return ['irrelevant_content', reason.slice(0, 180)];
    }
  }

  if (visibleText.length < 80) {
    const reason = title
      ? `Conteúdo insuficiente (${visibleText.length} chars visíveis) — ${title}`
      : `Conteúdo insuficiente (${visibleText.length} chars visíveis)`;
    return ['irrelevant_content', reason.slice(0, 180)];
  }

  const detail = title ? `Online (${statusCode}) — ${title}` : `Online (${statusCode})`;
  return ['online_relevant', detail.slice(0, 180)];
}

export function isValidCnpj(cnpj: string): boolean {
  const digits = (cnpj || '').replace(/\D/g, '');
  if (digits.length !== 14 || /^(\d)\1{13}$/.test(digits)) return false;

  const calcDigit = (base: string, weights: number[]): string => {
    let total = 0;
    for (let i = 0; i < weights.length; i += 1) {
      total += Number(base[i]) * weights[i];
    }
    const rem = total % 11;
    return rem < 2 ? '0' : String(11 - rem);
  };

  const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const w2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const d1 = calcDigit(digits.slice(0, 12), w1);
  const d2 = calcDigit(digits.slice(0, 12) + d1, w2);
  return digits.slice(-2) === d1 + d2;
}

function cleanEmails(candidates: string[], domain: string): string[] {
  const seen = new Set<string>();
  const sameDomain: string[] = [];
  const otherDomain: string[] = [];

  for (const raw of candidates) {
    const email = raw.trim().toLowerCase().replace(/[.,;:]+$/, '');
    if (!email || seen.has(email)) continue;
    if (NOISY_EMAIL_EXTENSIONS.some((ext) => email.endsWith(ext))) continue;
    const emailDomain = email.split('@')[1] || '';
    if (NOISY_EMAIL_DOMAINS.some((noisy) => emailDomain.includes(noisy))) continue;
    seen.add(email);
    if (emailDomain === domain || emailDomain.endsWith(`.${domain}`)) {
      sameDomain.push(email);
    } else {
      otherDomain.push(email);
    }
  }

  return [...sameDomain, ...otherDomain];
}

export function extractContactsFromHtml(html: string, domain: string, baseUrl = '') {
  if (!html) {
    return {
      scraped_emails: [] as string[],
      whatsapp: null as string | null,
      linkedin_url: null as string | null,
      instagram_url: null as string | null,
      facebook_url: null as string | null,
      cnpj: null as string | null,
      contact_urls: [] as string[],
    };
  }

  const $ = cheerio.load(html);
  const text = $('body').text().replace(/\s+/g, ' ').trim() || $.text().replace(/\s+/g, ' ').trim();
  const emailCandidates: string[] = Array.from(text.match(EMAIL_REGEX) ?? []);

  let whatsappUrl: string | null = null;
  let linkedinUrl: string | null = null;
  let instagramUrl: string | null = null;
  let facebookUrl: string | null = null;
  const contactUrls: string[] = [];

  const toSafeExternalHttpUrl = (rawHref: string): string | null => {
    try {
      const resolved = baseUrl ? new URL(rawHref, baseUrl) : new URL(rawHref);
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return null;
      return resolved.toString();
    } catch {
      return null;
    }
  };

  $('a[href]').each((_, el) => {
    const href = ($(el).attr('href') || '').trim();
    const lowerHref = href.toLowerCase();

    if (lowerHref.startsWith('mailto:')) {
      const addr = href.slice(7).split('?')[0].trim();
      if (addr) emailCandidates.push(addr);
      return;
    }

    const safeHttpHref = toSafeExternalHttpUrl(href);
    const safeLower = safeHttpHref ? safeHttpHref.toLowerCase() : '';

    if (
      !whatsappUrl &&
      ((safeHttpHref &&
        (safeLower.includes('wa.me/') ||
          safeLower.includes('api.whatsapp.com') ||
          safeLower.includes('web.whatsapp.com'))) ||
        lowerHref.startsWith('whatsapp://'))
    ) {
      whatsappUrl = safeHttpHref || href;
    } else if (!linkedinUrl && safeHttpHref && safeLower.includes('linkedin.com/')) {
      linkedinUrl = safeHttpHref;
    } else if (
      !instagramUrl &&
      safeHttpHref &&
      (safeLower.includes('instagram.com/') || safeLower.includes('instagr.am/'))
    ) {
      instagramUrl = safeHttpHref;
    } else if (
      !facebookUrl &&
      safeHttpHref &&
      (safeLower.includes('facebook.com/') || safeLower.includes('fb.com/') || safeLower.includes('fb.me/'))
    ) {
      facebookUrl = safeHttpHref;
    }

    if (baseUrl && safeHttpHref && CONTACT_PATH_HINTS.some((hint) => safeLower.includes(hint))) {
      try {
        const parsed = new URL(safeHttpHref);
        const host = parsed.hostname.toLowerCase();
        if ((host === domain || host.endsWith(`.${domain}`)) && !contactUrls.includes(safeHttpHref)) {
          contactUrls.push(safeHttpHref);
        }
      } catch {
        // ignore invalid href
      }
    }
  });

  if (!whatsappUrl) {
    const waMatch = WHATSAPP_REGEX.exec(html);
    if (waMatch) whatsappUrl = waMatch[0];
  }

  let validCnpj: string | null = null;
  const cnpjMatches = text.match(CNPJ_REGEX) || [];
  for (const cand of cnpjMatches) {
    if (isValidCnpj(cand)) {
      validCnpj = cand;
      break;
    }
  }

  return {
    scraped_emails: cleanEmails(emailCandidates, domain),
    whatsapp: whatsappUrl,
    linkedin_url: linkedinUrl,
    instagram_url: instagramUrl,
    facebook_url: facebookUrl,
    cnpj: validCnpj,
    contact_urls: contactUrls.slice(0, 2),
  };
}

async function readLimitedHtml(response: Response): Promise<string> {
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType && !contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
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

export async function fetchAndScrapeSite(
  domain: string,
  timeoutMs = 6000,
  scrapeContacts = true,
  ignoredDomains: readonly string[] = SOCIAL_AND_DIRECTORY_DOMAINS,
): Promise<SiteScrapeResult> {
  const userAgent = 'Mozilla/5.0 (compatible; B2BLeadPipeline/2.1)';

  for (const scheme of ['https', 'http'] as const) {
    const baseUrl = `${scheme}://${domain}`;
    try {
      if (!scrapeContacts) {
        const { response: headResp, finalUrl } = await safeFetchWithRedirects(baseUrl, timeoutMs, {
          method: 'HEAD',
          userAgent,
        });
        await headResp.body?.cancel().catch(() => {});
        const hasSsl = finalUrl.toLowerCase().startsWith('https://');
        if (isSocialOrDirectoryUrl(finalUrl, ignoredDomains)) {
          return {
            is_alive: false,
            has_ssl: hasSsl,
            site_health: 'redirected_social',
            site_details: `Domínio redireciona para rede social/agregador (${finalUrl})`,
            redirected_social_url: finalUrl,
            scraped_emails: [],
            whatsapp: null,
            linkedin_url: null,
            instagram_url: null,
            facebook_url: null,
            cnpj: null,
          };
        }
        if (headResp.status < 400) {
          return {
            is_alive: true,
            has_ssl: hasSsl,
            site_health: 'online_relevant',
            site_details: `Online (${headResp.status})`,
            redirected_social_url: null,
            scraped_emails: [],
            whatsapp: null,
            linkedin_url: null,
            instagram_url: null,
            facebook_url: null,
            cnpj: null,
          };
        }
        if (![403, 405, 406].includes(headResp.status)) continue;
      }

      const { response: getResp, finalUrl: finalGetUrl } = await safeFetchWithRedirects(baseUrl, timeoutMs, {
        method: 'GET',
        userAgent,
      });
      const hasSsl = finalGetUrl.toLowerCase().startsWith('https://');

      if (isSocialOrDirectoryUrl(finalGetUrl, ignoredDomains)) {
        await getResp.body?.cancel().catch(() => {});
        return {
          is_alive: false,
          has_ssl: hasSsl,
          site_health: 'redirected_social',
          site_details: `Domínio redireciona para rede social/agregador (${finalGetUrl})`,
          redirected_social_url: finalGetUrl,
          scraped_emails: [],
          whatsapp: null,
          linkedin_url: null,
          instagram_url: null,
          facebook_url: null,
          cnpj: null,
        };
      }

      if (getResp.status >= 400) {
        await getResp.body?.cancel().catch(() => {});
        continue;
      }

      if (!scrapeContacts) {
        await getResp.body?.cancel().catch(() => {});
        return {
          is_alive: true,
          has_ssl: hasSsl,
          site_health: 'online_relevant',
          site_details: `Online (${getResp.status})`,
          redirected_social_url: null,
          scraped_emails: [],
          whatsapp: null,
          linkedin_url: null,
          instagram_url: null,
          facebook_url: null,
          cnpj: null,
        };
      }

      const html = await readLimitedHtml(getResp);
      const [siteHealth, siteDetails] = analyzeHtmlRelevance(html, getResp.status);
      let contacts = extractContactsFromHtml(html, domain, finalGetUrl);

      if ((!contacts.scraped_emails.length || !contacts.whatsapp) && contacts.contact_urls.length > 0) {
        try {
          const { response: cResp, finalUrl: cFinalUrl } = await safeFetchWithRedirects(
            contacts.contact_urls[0],
            timeoutMs,
            { method: 'GET', userAgent },
          );
          if (cResp.status < 400) {
            const cHtml = await readLimitedHtml(cResp);
            const extra = extractContactsFromHtml(cHtml, domain, cFinalUrl);
            contacts = {
              scraped_emails: Array.from(new Set([...contacts.scraped_emails, ...extra.scraped_emails])),
              whatsapp: contacts.whatsapp || extra.whatsapp,
              linkedin_url: contacts.linkedin_url || extra.linkedin_url,
              instagram_url: contacts.instagram_url || extra.instagram_url,
              facebook_url: contacts.facebook_url || extra.facebook_url,
              cnpj: contacts.cnpj || extra.cnpj,
              contact_urls: contacts.contact_urls,
            };
          } else {
            await cResp.body?.cancel().catch(() => {});
          }
        } catch {
          // ignore secondary contact page failure
        }
      }

      return {
        is_alive: true,
        has_ssl: hasSsl,
        site_health: siteHealth,
        site_details: siteDetails,
        redirected_social_url: null,
        scraped_emails: contacts.scraped_emails,
        whatsapp: contacts.whatsapp,
        linkedin_url: contacts.linkedin_url,
        instagram_url: contacts.instagram_url,
        facebook_url: contacts.facebook_url,
        cnpj: contacts.cnpj,
      };
    } catch {
      continue;
    }
  }

  return {
    is_alive: false,
    has_ssl: false,
    site_health: 'offline',
    site_details: 'Domínio inacessível ou fora do ar',
    redirected_social_url: null,
    scraped_emails: [],
    whatsapp: null,
    linkedin_url: null,
    instagram_url: null,
    facebook_url: null,
    cnpj: null,
  };
}
