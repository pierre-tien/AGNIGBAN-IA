import React, { createContext, useContext, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';
import type { Announcement, AppVersion, DesignConfig, MapLayerConfig, PublicConfig } from './types';

export const FALLBACK_DESIGN: DesignConfig = {
  site_name: 'AGNIGBAN IA',
  slogan: 'Comprendre chaque territoire. Mieux anticiper ses vulnérabilités.',
  logo_url: '/src/assets/images/agnigban_ia_logo_1795388531793.jpg',
  primary_color: '#047857',
  secondary_color: '#f59e0b',
  button_color: '#059669',
  bg_overlay_opacity: 0.2,
  font_family: 'Plus Jakarta Sans',
  banner_enabled: false,
  banner_text: '',
  footer_text: 'AGNIGBAN IA — Intelligence Territoriale du Togo · Données sourcées et vérifiables.',
  default_theme: 'dark',
  nav_labels: {
    map: 'Carte',
    territories: 'Territoires',
    compare: 'Comparateur',
    assistant: 'Assistant',
    sources: 'Sources'
  }
};

interface PlatformConfigContextValue {
  config: PublicConfig;
  layers: MapLayerConfig[];
  announcements: Announcement[];
  versions: AppVersion[];
  refreshPlatformConfig: () => void;
}

const DEFAULT_PUBLIC_CONFIG: PublicConfig = {
  design: FALLBACK_DESIGN,
  designUpdatedAt: null,
  voice: {
    enabled: true,
    wake_phrase: 'AGNIGBAN IA',
    greeting_text: 'AGNIGBAN IA est à votre écoute. Que souhaitez-vous faire ?',
    default_speed: 1.0,
    auto_read_replies: true,
    default_lang: 'fr',
    privacy_no_audio_storage: true
  },
  ai: {
    enabled: true,
    model: 'gemini-4-hydrogen',
    rag_enabled: true,
    custom_notice: ''
  }
};

const PlatformConfigContext = createContext<PlatformConfigContextValue>({
  config: DEFAULT_PUBLIC_CONFIG,
  layers: [],
  announcements: [],
  versions: [],
  refreshPlatformConfig: () => {}
});

export function PlatformConfigProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();

  const configQuery = useQuery({
    queryKey: ['public-config'],
    queryFn: () => apiFetch<PublicConfig>('/api/public/config')
  });

  const layersQuery = useQuery({
    queryKey: ['public-map-layers'],
    queryFn: () => apiFetch<{ layers: MapLayerConfig[] }>('/api/public/map-layers')
  });

  const announcementsQuery = useQuery({
    queryKey: ['public-announcements'],
    queryFn: () => apiFetch<{ announcements: Announcement[] }>('/api/public/announcements')
  });

  const versionsQuery = useQuery({
    queryKey: ['public-versions'],
    queryFn: () => apiFetch<{ versions: AppVersion[] }>('/api/public/versions')
  });

  const config = configQuery.data ?? DEFAULT_PUBLIC_CONFIG;

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--agnigban-primary', config.design.primary_color);
    root.style.setProperty('--agnigban-secondary', config.design.secondary_color);
    root.style.setProperty('--agnigban-button', config.design.button_color);
    root.style.setProperty('--agnigban-font', config.design.font_family);
    if (config.design.site_name) {
      document.title = `${config.design.site_name} — Intelligence Territoriale du Togo`;
    }
  }, [config.design]);

  const refreshPlatformConfig = () => {
    queryClient.invalidateQueries({ queryKey: ['public-config'] });
    queryClient.invalidateQueries({ queryKey: ['public-map-layers'] });
    queryClient.invalidateQueries({ queryKey: ['public-announcements'] });
    queryClient.invalidateQueries({ queryKey: ['public-versions'] });
  };

  return (
    <PlatformConfigContext.Provider
      value={{
        config,
        layers: layersQuery.data?.layers ?? [],
        announcements: announcementsQuery.data?.announcements ?? [],
        versions: versionsQuery.data?.versions ?? [],
        refreshPlatformConfig
      }}
    >
      {children}
    </PlatformConfigContext.Provider>
  );
}

export function usePlatformConfig() {
  return useContext(PlatformConfigContext);
}
