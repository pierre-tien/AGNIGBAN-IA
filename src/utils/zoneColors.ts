export interface ZoneColorMeta {
  id: string;
  hex: string;
  labelFr: string;
  labelEn: string;
}

export const ZONE_COLOR_PALETTE: ZoneColorMeta[] = [
  { id: 'emerald', hex: '#059669', labelFr: 'vert émeraude', labelEn: 'emerald green' },
  { id: 'azure', hex: '#0284c7', labelFr: 'bleu azur', labelEn: 'azure blue' },
  { id: 'amber', hex: '#d97706', labelFr: 'ambre doré', labelEn: 'golden amber' },
  { id: 'violet', hex: '#7c3aed', labelFr: 'violet', labelEn: 'violet' },
  { id: 'coral', hex: '#e11d48', labelFr: 'corail rouge', labelEn: 'coral red' },
  { id: 'teal', hex: '#0d9488', labelFr: 'turquoise', labelEn: 'teal' },
  { id: 'indigo', hex: '#4f46e5', labelFr: 'bleu indigo', labelEn: 'indigo blue' },
  { id: 'olive', hex: '#65a30d', labelFr: 'vert olive', labelEn: 'olive green' },
  { id: 'orange', hex: '#ea580c', labelFr: 'orange vif', labelEn: 'bright orange' },
  { id: 'cyan', hex: '#0891b2', labelFr: 'bleu cyan', labelEn: 'cyan blue' },
  { id: 'magenta', hex: '#c026d3', labelFr: 'magenta', labelEn: 'magenta' },
  { id: 'forest', hex: '#15803d', labelFr: 'vert forêt', labelEn: 'forest green' }
];

/**
 * Deterministic color index mapping per territory so adjacent prefectures
 * inside each region (and all 6 regions at national level) always display
 * clearly distinct colors without collisions.
 */
const TERRITORY_PALETTE_INDEX: Record<string, number> = {
  // 6 Régions / District
  'REG-GL': 4,   // Corail rouge
  'REG-MAR': 0,  // Vert émeraude
  'REG-PLA': 2,  // Ambre doré
  'REG-CEN': 1,  // Bleu azur
  'REG-KAR': 3,  // Violet
  'REG-SAV': 5,  // Turquoise

  // Grand Lomé (2)
  'PREF-GOL': 4,
  'PREF-AGO': 2,

  // Maritime (6) -> 6 couleurs distinctes
  'PREF-ZIO': 0, // Vert émeraude
  'PREF-LAC': 1, // Bleu azur
  'PREF-VO': 2,  // Ambre doré
  'PREF-YOT': 3, // Violet
  'PREF-AVE': 4, // Corail rouge
  'PREF-BMO': 5, // Turquoise

  // Plateaux (12) -> 12 couleurs distinctes
  'PREF-HAH': 0,
  'PREF-OGO': 1,
  'PREF-ANI': 2,
  'PREF-EMO': 3,
  'PREF-KLO': 4,
  'PREF-AMO': 5,
  'PREF-WAW': 6,
  'PREF-MMO': 7,
  'PREF-AGU': 8,
  'PREF-KPE': 9,
  'PREF-AKE': 10,
  'PREF-DAN': 11,

  // Centrale (5)
  'PREF-TCD': 0,
  'PREF-TCB': 1,
  'PREF-BLI': 2,
  'PREF-SOT': 3,
  'PREF-MO': 4,

  // Kara (7)
  'PREF-KOZ': 0,
  'PREF-DNK': 1,
  'PREF-BAS': 2,
  'PREF-KER': 3,
  'PREF-DOU': 4,
  'PREF-BIN': 5,
  'PREF-ASS': 6,

  // Savanes (7)
  'PREF-TON': 0,
  'PREF-OSU': 1,
  'PREF-TAN': 2,
  'PREF-CIN': 3,
  'PREF-OTI': 4,
  'PREF-KPO': 5,
  'PREF-KPN': 6
};

export function getZoneColorMeta(territoryKey: string | null | undefined): ZoneColorMeta {
  if (!territoryKey) return ZONE_COLOR_PALETTE[0];
  const upper = territoryKey.toUpperCase();
  if (upper in TERRITORY_PALETTE_INDEX) {
    return ZONE_COLOR_PALETTE[TERRITORY_PALETTE_INDEX[upper] % ZONE_COLOR_PALETTE.length];
  }
  let hash = 0;
  for (let i = 0; i < upper.length; i++) {
    hash = (hash * 31 + upper.charCodeAt(i)) >>> 0;
  }
  return ZONE_COLOR_PALETTE[hash % ZONE_COLOR_PALETTE.length];
}
