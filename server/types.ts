export interface SiteScrapeResult {
  is_alive: boolean;
  has_ssl: boolean;
  site_health: 'online_relevant' | 'irrelevant_content' | 'redirected_social' | 'offline';
  site_details: string;
  redirected_social_url: string | null;
  scraped_emails: string[];
  whatsapp: string | null;
  linkedin_url: string | null;
  instagram_url: string | null;
  facebook_url: string | null;
  cnpj: string | null;
}

export interface PipelineMetrics {
  extracted_count: number;
  unique_domains_count: number;
  live_sites_count: number;
  enriched_count: number;
  verified_count: number;
  source_used: string;
}

export interface LeadRecord {
  company_name: string;
  raw_website?: string | null;
  raw_website_type?: 'none' | 'aggregator_only' | 'corporate_domain';
  category?: string | null;
  city?: string | null;
  state?: string | null;
  full_address?: string | null;
  domain?: string | null;
  has_ssl?: boolean;
  site_is_alive?: boolean;
  site_health?: string;
  site_details?: string;
  phone?: string | null;
  phone_e164?: string | null;
  phone_type?: string;
  is_whatsapp_likely?: boolean;
  whatsapp?: string | null;
  osm_whatsapp?: string | null;
  osm_instagram?: string | null;
  osm_facebook?: string | null;
  maps_email?: string | null;
  cnpj?: string | null;
  razao_social?: string | null;
  cnae?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  title?: string | null;
  seniority?: string | null;
  email?: string | null;
  email_status?: string | null;
  email_source?: string | null;
  scraped_emails?: string;
  scraped_linkedin_url?: string | null;
  linkedin_url?: string | null;
  social_url?: string | null;
  facebook_url?: string | null;
  place_id?: string | null;
  rating?: number | null;
  reviews?: number | null;
  lat?: number | null;
  lon?: number | null;
  digital_status?: string;
  commercial_diagnosis?: string;
  opportunity_score?: number;
  lead_score?: number;
}
