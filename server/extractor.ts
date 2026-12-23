import { PipelineCache } from './cache.ts';
import type { LeadRecord } from './types.ts';

const OVERPASS_URLS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const OSM_HEADERS = {
  'User-Agent': 'b2b_lead_pipeline/2.1',
  Accept: 'application/json, */*',
};

function stripAccents(text: string): string {
  return (text || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
}

const CATEGORY_TO_OSM_TAGS: Record<string, [string, string][]> = {
  odont: [['amenity', 'dentist']],
  dentist: [['amenity', 'dentist']],
  clinica: [['amenity', 'clinic'], ['amenity', 'doctors']],
  medic: [['amenity', 'clinic'], ['amenity', 'doctors']],
  saude: [['amenity', 'clinic'], ['amenity', 'doctors']],
  veterinar: [['amenity', 'veterinary']],
  pet: [['shop', 'pet'], ['amenity', 'veterinary']],
  fisioterap: [['healthcare', 'physiotherapist'], ['amenity', 'clinic']],
  psicolog: [['healthcare', 'psychotherapist'], ['amenity', 'clinic']],
  estetic: [['shop', 'beauty']],
  beleza: [['shop', 'beauty'], ['shop', 'hairdresser']],
  salao: [['shop', 'hairdresser'], ['shop', 'beauty']],
  cabeleir: [['shop', 'hairdresser']],
  barbear: [['shop', 'hairdresser']],
  farmac: [['amenity', 'pharmacy']],
  drogaria: [['amenity', 'pharmacy']],
  otica: [['shop', 'optician']],
  restauran: [['amenity', 'restaurant']],
  pizzar: [['amenity', 'restaurant'], ['amenity', 'fast_food']],
  hamburguer: [['amenity', 'fast_food'], ['amenity', 'restaurant']],
  lanchonete: [['amenity', 'fast_food'], ['amenity', 'cafe']],
  cafe: [['amenity', 'cafe']],
  padaria: [['shop', 'bakery']],
  confeitaria: [['shop', 'bakery'], ['shop', 'pastry']],
  supermercado: [['shop', 'supermarket']],
  mercado: [['shop', 'supermarket'], ['shop', 'convenience']],
  academia: [['leisure', 'fitness_centre']],
  pilates: [['leisure', 'fitness_centre'], ['leisure', 'sports_centre']],
  escola: [['amenity', 'school']],
  autoescola: [['amenity', 'driving_school']],
  hotel: [['tourism', 'hotel']],
  pousada: [['tourism', 'guest_house'], ['tourism', 'hotel']],
  advoc: [['office', 'lawyer']],
  juridic: [['office', 'lawyer']],
  contab: [['office', 'accountant']],
  imobil: [['office', 'estate_agent']],
  arquitet: [['office', 'architect']],
  engenhar: [['office', 'engineer'], ['office', 'company']],
  construtor: [['office', 'company'], ['office', 'engineer']],
  tecnologia: [['office', 'it'], ['office', 'company']],
  software: [['office', 'it'], ['office', 'company']],
  marketing: [['office', 'advertising_agency'], ['office', 'company']],
  agencia: [['office', 'advertising_agency'], ['office', 'company']],
  industr: [['man_made', 'works'], ['office', 'company'], ['industrial', 'factory']],
  fabrica: [['man_made', 'works'], ['industrial', 'factory']],
  metalurg: [['craft', 'metal_construction'], ['office', 'company']],
  marcenar: [['craft', 'carpenter'], ['shop', 'furniture']],
  moveis: [['shop', 'furniture']],
  mecanic: [['shop', 'car_repair']],
  oficina: [['shop', 'car_repair']],
  borrachar: [['shop', 'tyres'], ['shop', 'car_repair']],
  'lava jato': [['amenity', 'car_wash']],
  roupa: [['shop', 'clothes']],
  moda: [['shop', 'clothes']],
  construcao: [['shop', 'hardware'], ['shop', 'doityourself']],
  ferragem: [['shop', 'hardware']],
};

const OSM_CATEGORY_PT_BR: Record<string, string> = {
  dentist: 'clínicas odontológicas',
  clinic: 'clínicas médicas',
  doctors: 'consultórios médicos',
  veterinary: 'clínicas veterinárias',
  pet: 'pet shops',
  physiotherapist: 'clínicas de fisioterapia',
  psychotherapist: 'consultórios de psicologia',
  beauty: 'clínicas de estética e beleza',
  hairdresser: 'salões de beleza e barbearias',
  pharmacy: 'farmácias',
  optician: 'óticas',
  restaurant: 'restaurantes',
  fast_food: 'lanchonetes e restaurantes',
  cafe: 'cafeterias',
  bakery: 'padarias',
  pastry: 'confeitarias',
  supermarket: 'supermercados',
  convenience: 'mercados locais',
  fitness_centre: 'academias',
  sports_centre: 'centros esportivos',
  school: 'escolas',
  language_school: 'escolas de idiomas',
  driving_school: 'autoescolas',
  hotel: 'hotéis',
  guest_house: 'pousadas',
  lawyer: 'escritórios de advocacia',
  accountant: 'escritórios de contabilidade',
  estate_agent: 'imobiliárias',
  architect: 'escritórios de arquitetura',
  engineer: 'escritórios de engenharia',
  it: 'empresas de tecnologia',
  advertising_agency: 'agências de marketing',
  company: 'empresas locais',
  works: 'indústrias',
  factory: 'indústrias',
  metal_construction: 'metalúrgicas',
  carpenter: 'marcenarias',
  furniture: 'lojas de móveis',
  car_repair: 'oficinas mecânicas',
  tyres: 'auto centers e borracharias',
  car_wash: 'lava-jatos',
  clothes: 'lojas de moda',
  hardware: 'lojas de materiais e ferragens',
  doityourself: 'lojas de materiais de construção',
  shop: 'comércios locais',
};

export function humanizeOsmCategory(rawCategory: string | null | undefined): string {
  if (!rawCategory || typeof rawCategory !== 'string') return 'negócios locais';
  const cleaned = rawCategory.trim();
  if (!cleaned || cleaned.toLowerCase() === 'nan') return 'negócios locais';
  const lowered = cleaned.toLowerCase();
  if (lowered in OSM_CATEGORY_PT_BR) return OSM_CATEGORY_PT_BR[lowered];
  if (cleaned.includes('_')) return cleaned.replace(/_/g, ' ').trim();
  return cleaned;
}

export function resolveSource(requestedSource: string, outscraperApiKey: string | null): 'outscraper' | 'overpass' {
  const normalized = (requestedSource || 'auto').trim().toLowerCase();
  if (normalized === 'auto') {
    return outscraperApiKey ? 'outscraper' : 'overpass';
  }
  if (normalized !== 'outscraper' && normalized !== 'overpass') {
    throw new Error(`Fonte inválida: '${requestedSource}'. Use 'auto', 'outscraper' ou 'overpass'.`);
  }
  if (normalized === 'outscraper' && !outscraperApiKey) {
    throw new Error("OUTSCRAPER_API_KEY não configurada para a fonte 'outscraper'.");
  }
  return normalized;
}

export function parseQueryLocationAndTags(query: string): {
  city: string;
  state: string | null;
  tags: [string, string][];
} {
  const match = /\bem\s+([^,]+)(?:,\s*([A-Za-z]{2}))?$/i.exec(query.trim());
  let city: string;
  let state: string | null;
  let niche: string;

  if (match && match.index !== undefined) {
    city = match[1].trim();
    state = match[2] ? match[2].trim().toUpperCase() : null;
    niche = stripAccents(query.slice(0, match.index).trim().toLowerCase());
  } else {
    city = query.trim();
    state = null;
    niche = stripAccents(query.trim().toLowerCase());
  }

  const matchedTags: [string, string][] = [];
  for (const [keyword, tags] of Object.entries(CATEGORY_TO_OSM_TAGS)) {
    if (niche.includes(keyword)) {
      for (const tag of tags) {
        if (!matchedTags.some(([k, v]) => k === tag[0] && v === tag[1])) {
          matchedTags.push(tag);
        }
      }
    }
  }

  if (matchedTags.length === 0) {
    matchedTags.push(['office', 'company'], ['shop', 'yes']);
  }

  return { city, state, tags: matchedTags };
}

async function resolveCityBbox(
  city: string,
  state: string | null,
  timeoutMs = 10000,
): Promise<[string, string, string, string] | null> {
  const q = state ? `${city}, ${state}, Brazil` : `${city}, Brazil`;
  const params = new URLSearchParams({ q, format: 'json', limit: '1' });
  try {
    const resp = await fetch(`${NOMINATIM_URL}?${params.toString()}`, {
      headers: OSM_HEADERS,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (resp.ok) {
      const data = (await resp.json()) as Array<{ boundingbox?: [string, string, string, string] }>;
      if (Array.isArray(data) && data.length > 0 && data[0].boundingbox) {
        const [south, north, west, east] = data[0].boundingbox;
        return [String(south), String(west), String(north), String(east)];
      }
    }
  } catch {
    // fallback to area query
  }
  return null;
}

function buildOverpassQl(
  city: string,
  tags: [string, string][],
  limit: number,
  bbox: [string, string, string, string] | null,
  prospectingMode: string,
): string {
  const isLocal = prospectingMode.trim().toLowerCase() === 'local';
  const filterLines: string[] = [];
  let headerArea = '';
  let loc = '';

  if (bbox) {
    const [s, w, n, e] = bbox;
    loc = `(${s},${w},${n},${e})`;
  } else {
    const safeCity = city.replace(/"/g, '\\"');
    loc = '(area.searchArea)';
    headerArea = `area["name"="${safeCity}"]["boundary"="administrative"]->.searchArea;\n`;
  }

  for (const [k, v] of tags) {
    const base = v !== 'yes' ? `nwr["${k}"="${v}"]` : `nwr["${k}"]`;
    if (isLocal) {
      filterLines.push(`  ${base}["name"]${loc};`);
    } else {
      filterLines.push(`  ${base}["website"]${loc};`);
      filterLines.push(`  ${base}["contact:website"]${loc};`);
    }
  }

  const queryLimit = isLocal ? Math.max(limit, Math.min(limit * 2, limit + 50)) : Math.max(1, limit);
  return `[out:json][timeout:30];
${headerArea}(
${filterLines.join('\n')}
);
out center tags ${queryLimit};`;
}

function normalizeSocialTag(rawValue: string | undefined, platform: 'instagram' | 'facebook'): string | null {
  if (!rawValue || typeof rawValue !== 'string') return null;
  const val = rawValue.trim();
  if (!val) return null;
  if (/^https?:\/\//i.test(val)) return val;
  const handle = val.replace(/^[@/]+/, '');
  if (!handle) return null;
  if (platform === 'instagram') return `https://instagram.com/${handle}`;
  if (platform === 'facebook') return `https://facebook.com/${handle}`;
  return val;
}

function normalizeOverpassElement(
  el: Record<string, unknown>,
  defaultCity: string,
  defaultState: string | null,
): LeadRecord | null {
  const tags = (el.tags || {}) as Record<string, string | undefined>;
  const name = tags.name;
  if (!name) return null;

  const website = tags.website || tags['contact:website'] || tags.url || null;
  const osmWhatsapp = tags['contact:whatsapp'] || tags.whatsapp || null;
  const phone = tags.phone || tags['contact:phone'] || tags['contact:mobile'] || osmWhatsapp || null;
  const email = tags.email || tags['contact:email'] || null;
  const osmInstagram = normalizeSocialTag(tags['contact:instagram'] || tags.instagram, 'instagram');
  const osmFacebook = normalizeSocialTag(tags['contact:facebook'] || tags.facebook, 'facebook');

  const rawCategory =
    tags.amenity ||
    tags.healthcare ||
    tags.office ||
    tags.shop ||
    tags.craft ||
    tags.leisure ||
    tags.tourism ||
    tags.industrial ||
    tags.man_made;
  const category = humanizeOsmCategory(rawCategory);

  const street = (tags['addr:street'] || '').trim();
  const number = (tags['addr:housenumber'] || '').trim();
  const suburb = (tags['addr:suburb'] || '').trim();
  const addrParts: string[] = [];
  if (street) addrParts.push(number ? `${street}, ${number}` : street);
  if (suburb) addrParts.push(suburb);
  const fullAddress = addrParts.length > 0 ? addrParts.join(' - ') : null;

  const center = el.center as { lat?: number; lon?: number } | undefined;
  const lat = typeof el.lat === 'number' ? el.lat : center?.lat ?? null;
  const lon = typeof el.lon === 'number' ? el.lon : center?.lon ?? null;

  return {
    company_name: name,
    raw_website: website,
    category,
    city: tags['addr:city'] || defaultCity,
    state: tags['addr:state'] || defaultState,
    phone,
    osm_whatsapp: osmWhatsapp,
    osm_instagram: osmInstagram,
    osm_facebook: osmFacebook,
    full_address: fullAddress,
    rating: null,
    reviews: null,
    place_id: `osm_${String(el.type || 'node')}_${String(el.id)}`,
    maps_email: email,
    lat,
    lon,
  };
}

async function queryOverpassMirrors(ql: string, timeoutMs: number): Promise<Record<string, unknown>[] | null> {
  for (const overpassUrl of OVERPASS_URLS) {
    try {
      const resp = await fetch(overpassUrl, {
        method: 'POST',
        headers: {
          ...OSM_HEADERS,
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        },
        body: new URLSearchParams({ data: ql }).toString(),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!resp.ok) continue;
      const payload = (await resp.json()) as { remark?: string; elements?: Record<string, unknown>[] };
      if (!payload || typeof payload !== 'object') continue;
      const elements = Array.isArray(payload.elements) ? payload.elements : [];
      if (payload.remark && elements.length === 0) continue;
      return elements;
    } catch {
      continue;
    }
  }
  return null;
}

async function extractOverpass(
  queries: string[],
  limitPerQuery: number,
  cache: PipelineCache | null,
  timeoutMs: number,
  prospectingMode: string,
): Promise<LeadRecord[]> {
  const extracted: LeadRecord[] = [];
  const isLocal = prospectingMode.trim().toLowerCase() === 'local';

  for (const query of queries) {
    if (cache) {
      const cached = cache.getExtraction(query, limitPerQuery, 'overpass', prospectingMode);
      if (cached) {
        extracted.push(...(cached as unknown as LeadRecord[]));
        continue;
      }
    }

    const { city, state, tags } = parseQueryLocationAndTags(query);
    const bbox = await resolveCityBbox(city, state, Math.min(timeoutMs, 10000));
    const ql = buildOverpassQl(city, tags, limitPerQuery, bbox, prospectingMode);
    const elements = await queryOverpassMirrors(ql, timeoutMs);
    if (!elements) continue;

    const seenIds = new Set<string>();
    const candidates: LeadRecord[] = [];
    for (const el of elements) {
      if (!el || typeof el !== 'object') continue;
      const record = normalizeOverpassElement(el, city, state);
      if (!record) continue;
      const pid = String(record.place_id || '');
      if (pid && seenIds.has(pid)) continue;
      if (pid) seenIds.add(pid);
      candidates.push(record);
    }

    if (isLocal && candidates.length > limitPerQuery) {
      candidates.sort((a, b) => {
        const score = (r: LeadRecord) =>
          (r.phone || r.osm_whatsapp ? 0 : 4) + (!r.raw_website ? 0 : 2) + (r.osm_instagram || r.osm_facebook || r.maps_email ? 0 : 1);
        return score(a) - score(b);
      });
    }

    const queryRecords = candidates.slice(0, limitPerQuery);
    if (cache) {
      cache.setExtraction(query, limitPerQuery, queryRecords as unknown as Record<string, unknown>[], 'overpass', prospectingMode);
    }
    extracted.push(...queryRecords);
  }

  return extracted;
}

async function extractOutscraper(
  queries: string[],
  limitPerQuery: number,
  apiKey: string,
  cache: PipelineCache | null,
  timeoutMs: number,
  prospectingMode: string,
): Promise<LeadRecord[]> {
  const extracted: LeadRecord[] = [];
  const url = 'https://api.app.outscraper.com/maps/search-v3';

  for (const query of queries) {
    if (cache) {
      const cached = cache.getExtraction(query, limitPerQuery, 'outscraper', prospectingMode);
      if (cached) {
        extracted.push(...(cached as unknown as LeadRecord[]));
        continue;
      }
    }

    const params = new URLSearchParams({
      query,
      limit: String(limitPerQuery),
      language: 'pt',
      region: 'BR',
      async: 'false',
    });

    try {
      const resp = await fetch(`${url}?${params.toString()}`, {
        headers: { 'X-API-KEY': apiKey },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!resp.ok) continue;
      const json = (await resp.json()) as { data?: Array<Array<Record<string, unknown>>> };
      const batches = json.data || [];
      const queryRecords: LeadRecord[] = [];
      for (const batch of batches) {
        if (!Array.isArray(batch)) continue;
        for (const item of batch) {
          if (!item || typeof item !== 'object') continue;
          queryRecords.push({
            company_name: String(item.name || 'Sem nome'),
            raw_website: (item.site as string | null) ?? null,
            category: ((item.type || item.category) as string | null) ?? null,
            city: (item.city as string | null) ?? null,
            state: (item.state as string | null) ?? null,
            phone: (item.phone as string | null) ?? null,
            full_address: ((item.full_address || item.address) as string | null) ?? null,
            rating: typeof item.rating === 'number' ? item.rating : null,
            reviews: typeof item.reviews === 'number' ? item.reviews : null,
            place_id: ((item.place_id || item.google_id) as string | null) ?? null,
            maps_email: (item.email as string | null) ?? null,
            lat: typeof item.latitude === 'number' ? item.latitude : null,
            lon: typeof item.longitude === 'number' ? item.longitude : null,
          });
        }
      }
      if (cache) {
        cache.setExtraction(query, limitPerQuery, queryRecords as unknown as Record<string, unknown>[], 'outscraper', prospectingMode);
      }
      extracted.push(...queryRecords);
    } catch {
      continue;
    }
  }

  return extracted;
}

export async function extractLeads(options: {
  queries: string[];
  limitPerQuery: number;
  source?: string;
  apiKey?: string | null;
  cache?: PipelineCache | null;
  timeoutMs?: number;
  prospectingMode?: string;
}): Promise<LeadRecord[]> {
  const {
    queries,
    limitPerQuery,
    source = 'auto',
    apiKey = null,
    cache = null,
    timeoutMs = 45000,
    prospectingMode = 'corporate',
  } = options;

  if (!queries.length) throw new Error('A lista de queries não pode estar vazia.');
  const effectiveSource = resolveSource(source, apiKey);
  const mode = (prospectingMode || 'corporate').trim().toLowerCase();

  if (effectiveSource === 'outscraper' && apiKey) {
    return extractOutscraper(queries, limitPerQuery, apiKey, cache, timeoutMs, mode);
  }
  return extractOverpass(queries, limitPerQuery, cache, timeoutMs, mode);
}
