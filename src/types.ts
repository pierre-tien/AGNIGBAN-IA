export type Language = 'fr' | 'en' | 'ee';

export type AdminRole = 'super_admin' | 'data_admin' | 'content_admin' | 'tech_admin';
export type UserRole = 'user' | AdminRole;

export interface User {
  id: number;
  email: string;
  full_name: string;
  profession: string;
  preferred_lang: Language;
  role: string;
  is_active?: number;
  last_login_at?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface Territory {
  code: string;
  name: string;
  type: 'region' | 'prefecture';
  region_code: string;
  region_name: string;
  chef_lieu: string;
  lat: number;
  lng: number;
  population_total: number;
  population_male: number | null;
  population_female: number | null;
  area_km2: number | null;
  electricity_access_pct: number | null;
  electricity_scope: string;
  geojson_shape_name: string | null;
  data_year: string;
  data_limits: string;
}

export interface Indicator {
  id: number;
  territory_code: string;
  category: 'population' | 'education' | 'sante' | 'agriculture' | 'energie' | 'risques' | 'infrastructures';
  key: string;
  label: string;
  value_numeric: number | null;
  value_text: string | null;
  unit: string;
  year: string;
  source_id: string;
  is_demo: number;
  limits: string;
  source_name: string;
  source_producer: string;
  source_url: string;
  source_license?: string;
}

export interface Place {
  id: number;
  name: string;
  category: 'chef_lieu' | 'sante' | 'education' | 'marche' | 'energie' | 'infrastructure';
  subcategory: string;
  territory_code: string;
  territory_name?: string;
  region_name: string;
  lat: number;
  lng: number;
  operational_status: string;
  status_source: string;
  is_demo: number;
  source_id: string;
  source_name?: string;
}

export interface SourceDoc {
  id: string;
  name: string;
  producer: string;
  url: string;
  published_date: string;
  reference_year: string;
  license: string;
  coverage: string;
  limits: string;
}

export interface FavoriteItem {
  id: number;
  territory_code: string;
  created_at: string;
  name: string;
  type: 'region' | 'prefecture';
  region_name: string;
  chef_lieu: string;
  population_total: number;
}

export interface HistoryItem {
  id: number;
  query: string;
  territory_code: string | null;
  territory_name: string | null;
  created_at: string;
}

// ==========================================
// PLATFORM CONFIG, VOICE & ADMIN TYPES
// ==========================================
export interface DesignConfig {
  site_name: string;
  slogan: string;
  logo_url: string;
  primary_color: string;
  secondary_color: string;
  button_color: string;
  bg_overlay_opacity: number;
  font_family: 'Plus Jakarta Sans' | 'Inter' | 'Space Grotesk' | 'IBM Plex Sans';
  banner_enabled: boolean;
  banner_text: string;
  footer_text: string;
  default_theme: 'dark' | 'light';
  nav_labels: {
    map: string;
    territories: string;
    compare: string;
    assistant: string;
    sources: string;
  };
}

export interface PublicVoiceConfig {
  enabled: boolean;
  wake_phrase: string;
  greeting_text: string;
  default_speed: number;
  auto_read_replies: boolean;
  default_lang: string;
  privacy_no_audio_storage: boolean;
}

export interface PublicConfig {
  design: DesignConfig;
  designUpdatedAt: string | null;
  voice: PublicVoiceConfig;
  ai: {
    enabled: boolean;
    model: string;
    rag_enabled: boolean;
    custom_notice: string;
  };
}

export interface MapLayerConfig {
  id: string;
  name: string;
  description: string;
  category: string;
  layer_type: 'boundary' | 'choropleth' | 'markers' | 'geojson_overlay';
  color: string;
  symbol: string;
  is_visible: number;
  is_active: number;
  display_order: number;
  source_name: string;
  geojson_payload?: string | null;
  updated_at?: string;
}

export interface Announcement {
  id: number;
  title: string;
  message: string;
  category: 'new_feature' | 'major_update' | 'maintenance' | 'bug_fix' | 'new_data_source';
  is_published: number;
  scheduled_at?: string | null;
  expires_at?: string | null;
  created_at: string;
}

export interface AppVersion {
  id: number;
  version_number: string;
  title: string;
  new_features: string;
  fixes: string;
  status: 'draft' | 'published' | 'archived';
  release_date: string;
}

export interface VoiceMapAction {
  zoomDelta?: number;
  resetView?: boolean;
  boundaryLevel?: 'adm1' | 'adm2';
  choroplethTheme?: 'population' | 'energie' | 'zones';
  categoryFilter?: string;
  regionFilter?: string;
  searchQuery?: string;
  selectTerritoryCode?: string;
  focusCoords?: { lat: number; lng: number; zoom?: number };
}

export interface VoiceCommandResult {
  intent: string;
  confidence: number;
  actionType:
    | 'navigate'
    | 'map_control'
    | 'open_territory'
    | 'compare'
    | 'ask_ai'
    | 'clarify'
    | 'confirm_sensitive'
    | 'help'
    | 'disabled';
  targetRoute: string | null;
  territoryCodes: string[];
  categoryFilter: string | null;
  mapAction?: VoiceMapAction;
  spokenReply: string;
  displayText: string;
  requiresConfirmation: boolean;
  confirmationPrompt?: string;
  missingInfoQuestion?: string;
  sourcesCited: string[];
  isEweTextOnlyNotice?: string;
}

export interface DatasetRecord {
  id: number;
  title: string;
  description: string;
  format: 'csv' | 'geojson' | 'indicator_batch';
  category: string;
  source_name: string;
  source_url: string;
  reference_year: string;
  license: string;
  limits: string;
  status: 'draft' | 'validated' | 'published' | 'archived';
  validation_report: string;
  row_count: number;
  raw_payload?: string;
  current_version: number;
  created_at: string;
  updated_at: string;
  published_at: string | null;
}

export interface AuditLogEntry {
  id: number;
  actor_user_id: number | null;
  actor_email: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  result: 'success' | 'denied' | 'error';
  details: string;
  created_at: string;
}
