interface CacheEntry<T> {
  value: T;
  updatedAt: number;
}

export interface CachedSiteMeta {
  is_alive: boolean;
  has_ssl: boolean;
  site_health: string;
  site_details: string;
  redirected_social_url: string | null;
}

export class PipelineCache {
  private readonly ttlMs: number;
  private readonly extractionCache = new Map<string, CacheEntry<Record<string, unknown>[]>>();
  private readonly siteStatusCache = new Map<string, CacheEntry<CachedSiteMeta>>();
  private readonly siteContactsCache = new Map<string, CacheEntry<Record<string, unknown>>>();
  private readonly cnpjCache = new Map<string, CacheEntry<Record<string, unknown> | null>>();
  private readonly apolloCache = new Map<string, CacheEntry<Record<string, unknown> | null>>();
  private readonly mxCache = new Map<string, CacheEntry<boolean>>();
  private readonly emailCache = new Map<string, CacheEntry<string>>();

  constructor(ttlDays = 30) {
    this.ttlMs = ttlDays > 0 ? ttlDays * 24 * 60 * 60 * 1000 : 0;
  }

  private getIfValid<T>(store: Map<string, CacheEntry<T>>, key: string): { hit: boolean; value?: T } {
    const entry = store.get(key);
    if (!entry) return { hit: false };
    if (this.ttlMs > 0 && Date.now() - entry.updatedAt > this.ttlMs) {
      store.delete(key);
      return { hit: false };
    }
    return { hit: true, value: entry.value };
  }

  private setEntry<T>(store: Map<string, CacheEntry<T>>, key: string, value: T): void {
    store.set(key, { value, updatedAt: Date.now() });
  }

  getExtraction(query: string, limit: number, source = 'outscraper', mode = 'corporate'): Record<string, unknown>[] | null {
    const normalizedMode = (mode || 'corporate').trim().toLowerCase();
    const key = `${source}::${normalizedMode}::${query.trim().toLowerCase()}::${limit}`;
    const res = this.getIfValid(this.extractionCache, key);
    return res.hit && res.value ? res.value : null;
  }

  setExtraction(query: string, limit: number, records: Record<string, unknown>[], source = 'outscraper', mode = 'corporate'): void {
    const normalizedMode = (mode || 'corporate').trim().toLowerCase();
    const key = `${source}::${normalizedMode}::${query.trim().toLowerCase()}::${limit}`;
    this.setEntry(this.extractionCache, key, records);
  }

  getSiteMeta(domain: string): CachedSiteMeta | null {
    const res = this.getIfValid(this.siteStatusCache, domain.toLowerCase());
    return res.hit && res.value ? res.value : null;
  }

  setSiteStatus(
    domain: string,
    is_alive: boolean,
    has_ssl = false,
    site_health?: string,
    site_details = '',
    redirected_social_url: string | null = null,
  ): void {
    const effectiveHealth = site_health || (is_alive ? 'online_relevant' : 'offline');
    this.setEntry(this.siteStatusCache, domain.toLowerCase(), {
      is_alive,
      has_ssl,
      site_health: effectiveHealth,
      site_details: site_details || '',
      redirected_social_url: redirected_social_url || null,
    });
  }

  getSiteContacts(domain: string): Record<string, unknown> | null {
    const res = this.getIfValid(this.siteContactsCache, domain.toLowerCase());
    return res.hit && res.value ? res.value : null;
  }

  setSiteContacts(domain: string, contacts: Record<string, unknown>): void {
    this.setEntry(this.siteContactsCache, domain.toLowerCase(), contacts);
  }

  getCnpj(cnpjDigits: string): { hit: boolean; value: Record<string, unknown> | null } {
    const res = this.getIfValid(this.cnpjCache, cnpjDigits);
    return { hit: res.hit, value: res.value ?? null };
  }

  setCnpj(cnpjDigits: string, payload: Record<string, unknown> | null): void {
    this.setEntry(this.cnpjCache, cnpjDigits, payload);
  }

  getApollo(domain: string): { hit: boolean; value: Record<string, unknown> | null } {
    const res = this.getIfValid(this.apolloCache, domain.toLowerCase());
    return { hit: res.hit, value: res.value ?? null };
  }

  setApollo(domain: string, payload: Record<string, unknown> | null): void {
    this.setEntry(this.apolloCache, domain.toLowerCase(), payload);
  }

  getMxStatus(domain: string): boolean | null {
    const res = this.getIfValid(this.mxCache, domain.toLowerCase());
    return res.hit && res.value !== undefined ? res.value : null;
  }

  setMxStatus(domain: string, hasMx: boolean): void {
    this.setEntry(this.mxCache, domain.toLowerCase(), hasMx);
  }

  getEmailStatus(email: string): string | null {
    const res = this.getIfValid(this.emailCache, email.toLowerCase());
    return res.hit && res.value ? res.value : null;
  }

  setEmailStatus(email: string, status: string): void {
    this.setEntry(this.emailCache, email.toLowerCase(), status);
  }
}

export const sharedPipelineCache = new PipelineCache(30);
