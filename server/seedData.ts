export interface SourceSeed {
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

export interface TerritorySeed {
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

export interface IndicatorSeed {
  territory_code: string;
  category: 'population' | 'education' | 'sante' | 'agriculture' | 'energie' | 'risques' | 'infrastructures';
  key: string;
  label: string;
  value_numeric: number | null;
  value_text: string | null;
  unit: string;
  year: string;
  source_id: string;
  is_demo: boolean;
  limits: string;
}

export interface PlaceSeed {
  name: string;
  category: 'chef_lieu' | 'sante' | 'education' | 'marche' | 'energie' | 'infrastructure';
  subcategory: string;
  territory_code: string;
  region_name: string;
  lat: number;
  lng: number;
  operational_status: string;
  status_source: string;
  is_demo: boolean;
  source_id: string;
}

export const SOURCES_SEED: SourceSeed[] = [
  {
    id: 'src-inseed-rgph5',
    name: '5e Recensement Général de la Population et de l’Habitat (RGPH-5)',
    producer: 'INSEED Togo (Institut National de la Statistique et des Études Économiques et Démographiques)',
    url: 'https://inseed.tg/',
    published_date: '2023-04-04',
    reference_year: '2022',
    license: 'Données publiques nationales — INSEED Togo',
    coverage: 'National : 5 régions administratives, District Autonome du Grand Lomé et 39 préfectures',
    limits: 'Les chiffres officiels publiés ici couvrent les effectifs totaux et la répartition par sexe (novembre 2022). Les superficies préfectorales officielles harmonisées post-création des 39 préfectures ne sont pas toutes publiées dans cette synthèse.'
  },
  {
    id: 'src-geoboundaries-osm',
    name: 'Limites administratives du Togo (ADM1 & ADM2) — geoBoundaries / OpenStreetMap',
    producer: 'geoBoundaries (William & Mary GeoLab) / OpenStreetMap (Wambacher)',
    url: 'https://geodata.gouv.tg/',
    published_date: '2023-12-12',
    reference_year: '2017 (mise à jour OSM 2023)',
    license: 'ODbL 1.0 (ADM1) / CC-BY-SA 2.0 (ADM2)',
    coverage: '5 régions (ADM1) et 37 polygones préfectoraux/communaux (ADM2)',
    limits: 'La couche ADM2 OpenStreetMap/Wambacher contient 37 géométries (millésime 2017) alors que le découpage administratif RGPH-5 compte 39 préfectures (Agoè-Nyivé, Oti-Sud et Kpendjal-Ouest sont localisées par chef-lieu et rattachées statistiquement sans fabriquer de frontières fictives).'
  },
  {
    id: 'src-opendata-tg',
    name: 'Portail Open Data du Gouvernement du Togo',
    producer: 'Ministère de l’Économie Numérique et de la Transformation Digitale / Togo Data Lab',
    url: 'https://opendata.gouv.tg/datasets',
    published_date: '2024',
    reference_year: '2020-2024',
    license: 'Licence Ouverte République Togolaise',
    coverage: 'National (infrastructures sanitaires publiques et privées, marchés agricoles, énergie, données sectorielles)',
    limits: 'L’extraction automatisée en direct des fichiers CSV complets (milliers de formations sanitaires et parcelles agricoles) nécessite l’importation dédiée des jeux de données bruts depuis le portail.'
  },
  {
    id: 'src-geodata-tg',
    name: 'Géoportail Open Data National du Togo',
    producer: 'Ministère en charge de la Planification / Togo AI Lab (PRISE II)',
    url: 'https://geodata.gouv.tg/',
    published_date: '2024',
    reference_year: '2022-2024',
    license: 'Données publiques gouvernementales',
    coverage: 'National : couches thématiques santé, éducation, électrification, infrastructures publiques',
    limits: 'Les statuts opérationnels temps réel des équipements locaux ne sont renseignés que lorsqu’une source officielle les confirme explicitement.'
  },
  {
    id: 'src-planif-edu',
    name: 'Annuaires Statistiques Nationaux de l’Éducation',
    producer: 'Ministère des Enseignements Primaire, Secondaire et Technique (MEPST)',
    url: 'https://planifeducation.gouv.tg/index.php/liste-des-annuaires-nationals/',
    published_date: '2023',
    reference_year: '2021-2023',
    license: 'Publication officielle MEPST',
    coverage: 'National (préscolaire, primaire, secondaire général et technique par région et inspection)',
    limits: 'Les annuaires PDF/tableaux par inspection scolaire doivent être consolidés par préfecture avant comparaison directe avec le maillage communal.'
  },
  {
    id: 'src-energie-tg',
    name: 'Suivi de l’accès à l’électricité par région',
    producer: 'Ministère des Mines et de l’Énergie / ARSE / AT2ER',
    url: 'https://opendata.gouv.tg/datasets',
    published_date: '2024',
    reference_year: '2024',
    license: 'Données publiques sectorielles',
    coverage: 'Agrégation régionale (Maritime/Grand Lomé, Plateaux, Centrale, Kara, Savanes)',
    limits: 'Les taux consolidés vérifiés disponibles localement sont publiés à l’échelle régionale (~97% Maritime/Grand Lomé, ~70% Kara, ~67% Centrale, ~61% Plateaux, ~48% Savanes). Les taux préfectoraux désagrégés sont marqués « Donnée non disponible » ou en démonstration explicite.'
  },
  {
    id: 'src-adaptogo-risques',
    name: 'Indices FSI (Flood Susceptibility Index) et FRI (Flood Risk Index)',
    producer: 'Plateforme AdapTogo / Ministère de l’Environnement et des Ressources Forestières',
    url: 'https://adaptogo.tg/',
    published_date: '2023',
    reference_year: '2022-2023',
    license: 'Données publiques climat & résilience',
    coverage: 'National (bassins versants, zones inondables, vulnérabilité climatique)',
    limits: 'Les valeurs numériques locales FSI/FRI présentes dans cet espace sans import raster/CSV complet sont strictement identifiées comme « DÉMONSTRATION — valeur fictive » ou « Donnée non disponible ».'
  },
  {
    id: 'src-demo',
    name: 'Jeu d’illustration technique (DÉMONSTRATION — valeur fictive)',
    producer: 'AGNIGBAN IA — Module de démonstration analytique',
    url: 'https://opendata.gouv.tg/datasets',
    published_date: '2025',
    reference_year: 'DÉMONSTRATION',
    license: 'Usage démonstration uniquement — Ne pas citer comme statistique officielle',
    coverage: 'Échantillon préfectoral illustratif',
    limits: 'DÉMONSTRATION — valeur fictive utilisée exclusivement pour démontrer les graphiques, le comparateur et les filtres en l’absence d’import CSV complet.'
  }
];

export const TERRITORIES_SEED: TerritorySeed[] = [
  // 5 Régions + Grand Lomé
  {
    code: 'REG-GL',
    name: 'Grand Lomé (District Autonome)',
    type: 'region',
    region_code: 'REG-GL',
    region_name: 'Grand Lomé',
    chef_lieu: 'Lomé',
    lat: 6.1319,
    lng: 1.2228,
    population_total: 2188376,
    population_male: 1060504,
    population_female: 1127872,
    area_km2: null,
    electricity_access_pct: 97,
    electricity_scope: 'Moyenne régionale Maritime incluant Grand Lomé (~97%)',
    geojson_shape_name: null,
    data_year: '2022',
    data_limits: 'Superficie exacte dissociée de la Maritime non consolidée dans la couche ADM1 2017 (Lomé inclus dans Maritime Region côté geoBoundaries).'
  },
  {
    code: 'REG-MAR',
    name: 'Région Maritime',
    type: 'region',
    region_code: 'REG-MAR',
    region_name: 'Maritime',
    chef_lieu: 'Tsévié',
    lat: 6.4261,
    lng: 1.2133,
    population_total: 1346615,
    population_male: 642876,
    population_female: 703739,
    area_km2: 6280,
    electricity_access_pct: 97,
    electricity_scope: 'Taux régional Maritime incluant Grand Lomé (~97%)',
    geojson_shape_name: 'Maritime Region',
    data_year: '2022',
    data_limits: 'Population RGPH-5 2022 hors District Autonome du Grand Lomé (1 346 615 hab. ; avec Grand Lomé : 3 534 991 hab.). La superficie ~6 280 km² inclut l’ensemble Maritime + Grand Lomé.'
  },
  {
    code: 'REG-PLA',
    name: 'Région des Plateaux',
    type: 'region',
    region_code: 'REG-PLA',
    region_name: 'Plateaux',
    chef_lieu: 'Atakpamé',
    lat: 7.5333,
    lng: 1.1333,
    population_total: 1635946,
    population_male: 806154,
    population_female: 829792,
    area_km2: 17206,
    electricity_access_pct: 61,
    electricity_scope: 'Taux d’accès régional (~61%)',
    geojson_shape_name: 'Plateaux Region',
    data_year: '2022',
    data_limits: 'Superficie approximative (~17 206 km²). Taux d’électrification issu du suivi sectoriel 2024.'
  },
  {
    code: 'REG-CEN',
    name: 'Région Centrale',
    type: 'region',
    region_code: 'REG-CEN',
    region_name: 'Centrale',
    chef_lieu: 'Sokodé',
    lat: 8.9833,
    lng: 1.1333,
    population_total: 795529,
    population_male: 397336,
    population_female: 398193,
    area_km2: 13094,
    electricity_access_pct: 67,
    electricity_scope: 'Taux d’accès régional (~67%)',
    geojson_shape_name: 'Centrale Region',
    data_year: '2022',
    data_limits: 'Superficie approximative (~13 094 km²). Population officielle INSEED RGPH-5 2022.'
  },
  {
    code: 'REG-KAR',
    name: 'Région de la Kara',
    type: 'region',
    region_code: 'REG-KAR',
    region_name: 'Kara',
    chef_lieu: 'Kara',
    lat: 9.5511,
    lng: 1.1861,
    population_total: 985512,
    population_male: 488225,
    population_female: 497287,
    area_km2: 11589,
    electricity_access_pct: 70,
    electricity_scope: 'Taux d’accès régional (~70%)',
    geojson_shape_name: 'Kara Region',
    data_year: '2022',
    data_limits: 'Superficie approximative (~11 589 km²). Population officielle INSEED RGPH-5 2022.'
  },
  {
    code: 'REG-SAV',
    name: 'Région des Savanes',
    type: 'region',
    region_code: 'REG-SAV',
    region_name: 'Savanes',
    chef_lieu: 'Dapaong',
    lat: 10.8622,
    lng: 0.2076,
    population_total: 1143520,
    population_male: 549415,
    population_female: 594105,
    area_km2: 8497,
    electricity_access_pct: 48,
    electricity_scope: 'Taux d’accès régional (~48%)',
    geojson_shape_name: 'Savanes Region',
    data_year: '2022',
    data_limits: 'Superficie approximative (~8 497 km²). Population officielle INSEED RGPH-5 2022.'
  },

  // 39 Préfectures officielles (RGPH-5 2022)
  // Grand Lomé (2)
  {
    code: 'PREF-GOL',
    name: 'Golfe',
    type: 'prefecture',
    region_code: 'REG-GL',
    region_name: 'Grand Lomé',
    chef_lieu: 'Lomé',
    lat: 6.1319,
    lng: 1.2228,
    population_total: 1305681,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Grand Lomé/Maritime (~97%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Golfe',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022. Dans la couche OSM 2017, Golfe et Lome Commune forment des polygones distincts.'
  },
  {
    code: 'PREF-AGO',
    name: 'Agoè-Nyivé',
    type: 'prefecture',
    region_code: 'REG-GL',
    region_name: 'Grand Lomé',
    chef_lieu: 'Agoè-Nyivé',
    lat: 6.2244,
    lng: 1.2014,
    population_total: 882695,
    population_male: null,
    population_female: null,
    area_km2: 167,
    electricity_access_pct: null,
    electricity_scope: 'Parent Grand Lomé/Maritime (~97%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: null,
    data_year: '2022',
    data_limits: 'Préfecture issue du découpage du Golfe ; polygone dédié absent de la couche ADM2 OSM 2017 (localisation ponctuelle vérifiée).'
  },

  // Maritime (6)
  {
    code: 'PREF-ZIO',
    name: 'Zio',
    type: 'prefecture',
    region_code: 'REG-MAR',
    region_name: 'Maritime',
    chef_lieu: 'Tsévié',
    lat: 6.4261,
    lng: 1.2133,
    population_total: 500032,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Maritime (~97% incl. Lomé) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Zio',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-LAC',
    name: 'Lacs',
    type: 'prefecture',
    region_code: 'REG-MAR',
    region_name: 'Maritime',
    chef_lieu: 'Aného',
    lat: 6.2286,
    lng: 1.5919,
    population_total: 241247,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Maritime ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Lacs',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-VO',
    name: 'Vo',
    type: 'prefecture',
    region_code: 'REG-MAR',
    region_name: 'Maritime',
    chef_lieu: 'Vogan',
    lat: 6.3333,
    lng: 1.5333,
    population_total: 224411,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Maritime ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Vo',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-YOT',
    name: 'Yoto',
    type: 'prefecture',
    region_code: 'REG-MAR',
    region_name: 'Maritime',
    chef_lieu: 'Tabligbo',
    lat: 6.5833,
    lng: 1.5000,
    population_total: 174851,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Maritime ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Yoto',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-AVE',
    name: 'Avé',
    type: 'prefecture',
    region_code: 'REG-MAR',
    region_name: 'Maritime',
    chef_lieu: 'Kévé',
    lat: 6.4333,
    lng: 0.9333,
    population_total: 111214,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Maritime ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Ave',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-BMO',
    name: 'Bas-Mono',
    type: 'prefecture',
    region_code: 'REG-MAR',
    region_name: 'Maritime',
    chef_lieu: 'Afagnan',
    lat: 6.5000,
    lng: 1.6167,
    population_total: 94860,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Maritime ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Bas-Mono',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },

  // Plateaux (12)
  {
    code: 'PREF-HAH',
    name: 'Haho',
    type: 'prefecture',
    region_code: 'REG-PLA',
    region_name: 'Plateaux',
    chef_lieu: 'Notsé',
    lat: 6.9500,
    lng: 1.1667,
    population_total: 305096,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Plateaux (~61%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Haho',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-OGO',
    name: 'Ogou',
    type: 'prefecture',
    region_code: 'REG-PLA',
    region_name: 'Plateaux',
    chef_lieu: 'Atakpamé',
    lat: 7.5333,
    lng: 1.1333,
    population_total: 253467,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Plateaux (~61%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Ogou',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-ANI',
    name: 'Anié',
    type: 'prefecture',
    region_code: 'REG-PLA',
    region_name: 'Plateaux',
    chef_lieu: 'Anié',
    lat: 7.7500,
    lng: 1.2000,
    population_total: 180158,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Plateaux (~61%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Anié',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-EMO',
    name: 'Est-Mono',
    type: 'prefecture',
    region_code: 'REG-PLA',
    region_name: 'Plateaux',
    chef_lieu: 'Elavagnon',
    lat: 7.9833,
    lng: 1.2833,
    population_total: 164460,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Plateaux (~61%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Est-Mono',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-KLO',
    name: 'Kloto',
    type: 'prefecture',
    region_code: 'REG-PLA',
    region_name: 'Plateaux',
    chef_lieu: 'Kpalimé',
    lat: 6.9000,
    lng: 0.6333,
    population_total: 145986,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Plateaux (~61%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Kloto',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-AMO',
    name: 'Amou',
    type: 'prefecture',
    region_code: 'REG-PLA',
    region_name: 'Plateaux',
    chef_lieu: 'Amlamé',
    lat: 7.4667,
    lng: 0.9000,
    population_total: 114172,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Plateaux (~61%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Amou',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-WAW',
    name: 'Wawa',
    type: 'prefecture',
    region_code: 'REG-PLA',
    region_name: 'Plateaux',
    chef_lieu: 'Badou',
    lat: 7.5833,
    lng: 0.6000,
    population_total: 101300,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Plateaux (~61%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Wawa',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-MMO',
    name: 'Moyen-Mono',
    type: 'prefecture',
    region_code: 'REG-PLA',
    region_name: 'Plateaux',
    chef_lieu: 'Tohoun',
    lat: 7.0167,
    lng: 1.6167,
    population_total: 90505,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Plateaux (~61%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Moyen-Mono',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-AGU',
    name: 'Agou',
    type: 'prefecture',
    region_code: 'REG-PLA',
    region_name: 'Plateaux',
    chef_lieu: 'Agou-Gadzépé',
    lat: 6.8500,
    lng: 0.7500,
    population_total: 85793,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Plateaux (~61%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Agou',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-KPE',
    name: 'Kpélé',
    type: 'prefecture',
    region_code: 'REG-PLA',
    region_name: 'Plateaux',
    chef_lieu: 'Kpélé-Adéta',
    lat: 7.1167,
    lng: 0.7333,
    population_total: 80939,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Plateaux (~61%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Kpélé',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-AKE',
    name: 'Akébou',
    type: 'prefecture',
    region_code: 'REG-PLA',
    region_name: 'Plateaux',
    chef_lieu: 'Kougnohou',
    lat: 7.7167,
    lng: 0.7833,
    population_total: 73830,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Plateaux (~61%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Akébou',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-DAN',
    name: 'Danyi',
    type: 'prefecture',
    region_code: 'REG-PLA',
    region_name: 'Plateaux',
    chef_lieu: 'Danyi-Apéyémé',
    lat: 7.2000,
    lng: 0.7000,
    population_total: 40240,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Plateaux (~61%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Danyi',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },

  // Centrale (5)
  {
    code: 'PREF-TCD',
    name: 'Tchaoudjo',
    type: 'prefecture',
    region_code: 'REG-CEN',
    region_name: 'Centrale',
    chef_lieu: 'Sokodé',
    lat: 8.9833,
    lng: 1.1333,
    population_total: 240360,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Centrale (~67%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Tchaoudjo',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-TCB',
    name: 'Tchamba',
    type: 'prefecture',
    region_code: 'REG-CEN',
    region_name: 'Centrale',
    chef_lieu: 'Tchamba',
    lat: 9.0333,
    lng: 1.4167,
    population_total: 200585,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Centrale (~67%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Tchamba',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-BLI',
    name: 'Blitta',
    type: 'prefecture',
    region_code: 'REG-CEN',
    region_name: 'Centrale',
    chef_lieu: 'Blitta',
    lat: 8.3167,
    lng: 0.9833,
    population_total: 163272,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Centrale (~67%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Blitta',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-SOT',
    name: 'Sotouboua',
    type: 'prefecture',
    region_code: 'REG-CEN',
    region_name: 'Centrale',
    chef_lieu: 'Sotouboua',
    lat: 8.5667,
    lng: 0.9833,
    population_total: 138864,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Centrale (~67%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Sotouboua',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-MO',
    name: 'Mô',
    type: 'prefecture',
    region_code: 'REG-CEN',
    region_name: 'Centrale',
    chef_lieu: 'Djarkpanga',
    lat: 8.6833,
    lng: 0.5667,
    population_total: 52448,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Centrale (~67%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Plaine de Mô',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022. Nommée « Plaine de Mô » dans la couche OSM/geoBoundaries.'
  },

  // Kara (7)
  {
    code: 'PREF-KOZ',
    name: 'Kozah',
    type: 'prefecture',
    region_code: 'REG-KAR',
    region_name: 'Kara',
    chef_lieu: 'Kara',
    lat: 9.5511,
    lng: 1.1861,
    population_total: 283738,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Kara (~70%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Kozah',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-DNK',
    name: 'Dankpen',
    type: 'prefecture',
    region_code: 'REG-KAR',
    region_name: 'Kara',
    chef_lieu: 'Guérin-Kouka',
    lat: 9.6833,
    lng: 0.6000,
    population_total: 185662,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Kara (~70%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Dankpen',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-BAS',
    name: 'Bassar',
    type: 'prefecture',
    region_code: 'REG-KAR',
    region_name: 'Kara',
    chef_lieu: 'Bassar',
    lat: 9.2500,
    lng: 0.7833,
    population_total: 152065,
    population_male: null,
    population_female: null,
    area_km2: 3425,
    electricity_access_pct: null,
    electricity_scope: 'Parent Kara (~70%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Bassar',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022. Superficie indicative (~3 425 km²).'
  },
  {
    code: 'PREF-KER',
    name: 'Kéran',
    type: 'prefecture',
    region_code: 'REG-KAR',
    region_name: 'Kara',
    chef_lieu: 'Kanté',
    lat: 9.9667,
    lng: 1.0500,
    population_total: 128687,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Kara (~70%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Keran',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-DOU',
    name: 'Doufelgou',
    type: 'prefecture',
    region_code: 'REG-KAR',
    region_name: 'Kara',
    chef_lieu: 'Niamtougou',
    lat: 9.7667,
    lng: 1.1000,
    population_total: 84767,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Kara (~70%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Doufelgou',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-BIN',
    name: 'Binah',
    type: 'prefecture',
    region_code: 'REG-KAR',
    region_name: 'Kara',
    chef_lieu: 'Pagouda',
    lat: 9.7500,
    lng: 1.3167,
    population_total: 84199,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Kara (~70%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Binah',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-ASS',
    name: 'Assoli',
    type: 'prefecture',
    region_code: 'REG-KAR',
    region_name: 'Kara',
    chef_lieu: 'Bafilo',
    lat: 9.3500,
    lng: 1.2667,
    population_total: 66394,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Kara (~70%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Assoli',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },

  // Savanes (7)
  {
    code: 'PREF-TON',
    name: 'Tône',
    type: 'prefecture',
    region_code: 'REG-SAV',
    region_name: 'Savanes',
    chef_lieu: 'Dapaong',
    lat: 10.8622,
    lng: 0.2076,
    population_total: 388775,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Savanes (~48%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Tone',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-OSU',
    name: 'Oti-Sud',
    type: 'prefecture',
    region_code: 'REG-SAV',
    region_name: 'Savanes',
    chef_lieu: 'Gando',
    lat: 10.3000,
    lng: 0.7833,
    population_total: 150376,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Savanes (~48%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: null,
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022. Polygone distinct absent de la couche ADM2 OSM 2017 (localisation ponctuelle du chef-lieu Gando).'
  },
  {
    code: 'PREF-TAN',
    name: 'Tandjouaré',
    type: 'prefecture',
    region_code: 'REG-SAV',
    region_name: 'Savanes',
    chef_lieu: 'Tandjouaré',
    lat: 10.6500,
    lng: 0.2000,
    population_total: 138867,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Savanes (~48%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Tandjouare',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-CIN',
    name: 'Cinkassé',
    type: 'prefecture',
    region_code: 'REG-SAV',
    region_name: 'Savanes',
    chef_lieu: 'Cinkassé',
    lat: 11.1000,
    lng: 0.0167,
    population_total: 128959,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Savanes (~48%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Cinkassé',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-OTI',
    name: 'Oti',
    type: 'prefecture',
    region_code: 'REG-SAV',
    region_name: 'Savanes',
    chef_lieu: 'Sansanné-Mango',
    lat: 10.3592,
    lng: 0.4708,
    population_total: 124848,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Savanes (~48%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Oti',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  },
  {
    code: 'PREF-KPO',
    name: 'Kpendjal-Ouest',
    type: 'prefecture',
    region_code: 'REG-SAV',
    region_name: 'Savanes',
    chef_lieu: 'Naki-Est',
    lat: 10.7500,
    lng: 0.5333,
    population_total: 123330,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Savanes (~48%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: null,
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022. Polygone distinct absent de la couche ADM2 OSM 2017 (localisation ponctuelle de Naki-Est).'
  },
  {
    code: 'PREF-KPN',
    name: 'Kpendjal',
    type: 'prefecture',
    region_code: 'REG-SAV',
    region_name: 'Savanes',
    chef_lieu: 'Mandouri',
    lat: 10.8333,
    lng: 0.8167,
    population_total: 88365,
    population_male: null,
    population_female: null,
    area_km2: null,
    electricity_access_pct: null,
    electricity_scope: 'Parent Savanes (~48%) ; taux préfectoral exact non désagrégé',
    geojson_shape_name: 'Kpendjal',
    data_year: '2022',
    data_limits: 'Population officielle RGPH-5 2022.'
  }
];

export const PLACES_SEED: PlaceSeed[] = [
  // Chefs-lieux de préfecture & régions (39 lieux administratifs réels)
  ...TERRITORIES_SEED.filter((t) => t.type === 'prefecture').map((t) => ({
    name: t.chef_lieu,
    category: 'chef_lieu' as const,
    subcategory: `Chef-lieu (${t.name})`,
    territory_code: t.code,
    region_name: t.region_name,
    lat: t.lat,
    lng: t.lng,
    operational_status: 'Non confirmé par flux temps réel',
    status_source: 'Référentiel administratif national',
    is_demo: false,
    source_id: 'src-inseed-rgph5'
  })),

  // Grands établissements de santé publics documentés (CHU / CHR)
  {
    name: 'CHU Sylvanus Olympio',
    category: 'sante',
    subcategory: 'Centre Hospitalier Universitaire (Public)',
    territory_code: 'PREF-GOL',
    region_name: 'Grand Lomé',
    lat: 6.1375,
    lng: 1.2139,
    operational_status: 'Établissement national de référence répertorié',
    status_source: 'Ministère de la Santé / Geodata Togo',
    is_demo: false,
    source_id: 'src-geodata-tg'
  },
  {
    name: 'CHU Campus de Lomé',
    category: 'sante',
    subcategory: 'Centre Hospitalier Universitaire (Public)',
    territory_code: 'PREF-GOL',
    region_name: 'Grand Lomé',
    lat: 6.1742,
    lng: 1.2116,
    operational_status: 'Établissement national de référence répertorié',
    status_source: 'Ministère de la Santé / Geodata Togo',
    is_demo: false,
    source_id: 'src-geodata-tg'
  },
  {
    name: 'CHR Lomé-Commune',
    category: 'sante',
    subcategory: 'Centre Hospitalier Régional (Public)',
    territory_code: 'PREF-AGO',
    region_name: 'Grand Lomé',
    lat: 6.2055,
    lng: 1.2041,
    operational_status: 'Établissement régional répertorié',
    status_source: 'Ministère de la Santé / Geodata Togo',
    is_demo: false,
    source_id: 'src-geodata-tg'
  },
  {
    name: 'CHR de Tsévié',
    category: 'sante',
    subcategory: 'Centre Hospitalier Régional (Public)',
    territory_code: 'PREF-ZIO',
    region_name: 'Maritime',
    lat: 6.4310,
    lng: 1.2102,
    operational_status: 'Établissement régional répertorié',
    status_source: 'Ministère de la Santé / Geodata Togo',
    is_demo: false,
    source_id: 'src-geodata-tg'
  },
  {
    name: 'CHR d’Atakpamé',
    category: 'sante',
    subcategory: 'Centre Hospitalier Régional (Public)',
    territory_code: 'PREF-OGO',
    region_name: 'Plateaux',
    lat: 7.5301,
    lng: 1.1260,
    operational_status: 'Établissement régional répertorié',
    status_source: 'Ministère de la Santé / Geodata Togo',
    is_demo: false,
    source_id: 'src-geodata-tg'
  },
  {
    name: 'CHR de Sokodé',
    category: 'sante',
    subcategory: 'Centre Hospitalier Régional (Public)',
    territory_code: 'PREF-TCD',
    region_name: 'Centrale',
    lat: 8.9810,
    lng: 1.1415,
    operational_status: 'Établissement régional répertorié',
    status_source: 'Ministère de la Santé / Geodata Togo',
    is_demo: false,
    source_id: 'src-geodata-tg'
  },
  {
    name: 'CHU de Kara',
    category: 'sante',
    subcategory: 'Centre Hospitalier Universitaire (Public)',
    territory_code: 'PREF-KOZ',
    region_name: 'Kara',
    lat: 9.5468,
    lng: 1.1904,
    operational_status: 'Établissement universitaire répertorié',
    status_source: 'Ministère de la Santé / Geodata Togo',
    is_demo: false,
    source_id: 'src-geodata-tg'
  },
  {
    name: 'CHR de Dapaong',
    category: 'sante',
    subcategory: 'Centre Hospitalier Régional (Public)',
    territory_code: 'PREF-TON',
    region_name: 'Savanes',
    lat: 10.8588,
    lng: 0.2041,
    operational_status: 'Établissement régional répertorié',
    status_source: 'Ministère de la Santé / Geodata Togo',
    is_demo: false,
    source_id: 'src-geodata-tg'
  },

  // Établissements d’enseignement supérieur & pôles éducatifs documentés
  {
    name: 'Université de Lomé',
    category: 'education',
    subcategory: 'Université publique',
    territory_code: 'PREF-GOL',
    region_name: 'Grand Lomé',
    lat: 6.1748,
    lng: 1.2135,
    operational_status: 'Établissement public répertorié',
    status_source: 'Annuaire MEPST / MESR',
    is_demo: false,
    source_id: 'src-planif-edu'
  },
  {
    name: 'Université de Kara',
    category: 'education',
    subcategory: 'Université publique',
    territory_code: 'PREF-KOZ',
    region_name: 'Kara',
    lat: 9.5565,
    lng: 1.1982,
    operational_status: 'Établissement public répertorié',
    status_source: 'Annuaire MEPST / MESR',
    is_demo: false,
    source_id: 'src-planif-edu'
  },
  {
    name: 'Lycée Technique d’Atakpamé',
    category: 'education',
    subcategory: 'Enseignement technique (Public)',
    territory_code: 'PREF-OGO',
    region_name: 'Plateaux',
    lat: 7.5210,
    lng: 1.1390,
    operational_status: 'Non confirmé par flux temps réel',
    status_source: 'Annuaire MEPST',
    is_demo: false,
    source_id: 'src-planif-edu'
  },
  {
    name: 'Lycée de Sokodé',
    category: 'education',
    subcategory: 'Enseignement secondaire (Public)',
    territory_code: 'PREF-TCD',
    region_name: 'Centrale',
    lat: 8.9920,
    lng: 1.1290,
    operational_status: 'Non confirmé par flux temps réel',
    status_source: 'Annuaire MEPST',
    is_demo: false,
    source_id: 'src-planif-edu'
  },
  {
    name: 'Lycée de Dapaong',
    category: 'education',
    subcategory: 'Enseignement secondaire (Public)',
    territory_code: 'PREF-TON',
    region_name: 'Savanes',
    lat: 10.8690,
    lng: 0.2140,
    operational_status: 'Non confirmé par flux temps réel',
    status_source: 'Annuaire MEPST',
    is_demo: false,
    source_id: 'src-planif-edu'
  },

  // Grands marchés agricoles et commerciaux documentés
  {
    name: 'Grand Marché d’Adawlato (Lomé)',
    category: 'marche',
    subcategory: 'Marché central urbain',
    territory_code: 'PREF-GOL',
    region_name: 'Grand Lomé',
    lat: 6.1268,
    lng: 1.2255,
    operational_status: 'Non confirmé par flux temps réel',
    status_source: 'OpenData Togo',
    is_demo: false,
    source_id: 'src-opendata-tg'
  },
  {
    name: 'Marché de Kpalimé (Château)',
    category: 'marche',
    subcategory: 'Marché agricole & vivrier',
    territory_code: 'PREF-KLO',
    region_name: 'Plateaux',
    lat: 6.9035,
    lng: 0.6310,
    operational_status: 'Non confirmé par flux temps réel',
    status_source: 'OpenData Togo',
    is_demo: false,
    source_id: 'src-opendata-tg'
  },
  {
    name: 'Marché d’Anié',
    category: 'marche',
    subcategory: 'Marché agricole majeur (coton / vivrier)',
    territory_code: 'PREF-ANI',
    region_name: 'Plateaux',
    lat: 7.7540,
    lng: 1.2020,
    operational_status: 'Non confirmé par flux temps réel',
    status_source: 'OpenData Togo',
    is_demo: false,
    source_id: 'src-opendata-tg'
  },
  {
    name: 'Grand Marché de Sokodé',
    category: 'marche',
    subcategory: 'Marché régional & agricole',
    territory_code: 'PREF-TCD',
    region_name: 'Centrale',
    lat: 8.9850,
    lng: 1.1360,
    operational_status: 'Non confirmé par flux temps réel',
    status_source: 'OpenData Togo',
    is_demo: false,
    source_id: 'src-opendata-tg'
  },
  {
    name: 'Grand Marché de Kara',
    category: 'marche',
    subcategory: 'Marché régional & agricole',
    territory_code: 'PREF-KOZ',
    region_name: 'Kara',
    lat: 9.5495,
    lng: 1.1890,
    operational_status: 'Non confirmé par flux temps réel',
    status_source: 'OpenData Togo',
    is_demo: false,
    source_id: 'src-opendata-tg'
  },
  {
    name: 'Marché de Dapaong',
    category: 'marche',
    subcategory: 'Marché transfrontalier & agricole',
    territory_code: 'PREF-TON',
    region_name: 'Savanes',
    lat: 10.8615,
    lng: 0.2090,
    operational_status: 'Non confirmé par flux temps réel',
    status_source: 'OpenData Togo',
    is_demo: false,
    source_id: 'src-opendata-tg'
  },

  // Énergie & Infrastructures stratégiques documentées
  {
    name: 'Barrage hydroélectrique de Nangbéto',
    category: 'energie',
    subcategory: 'Centrale hydroélectrique (CEB)',
    territory_code: 'PREF-OGO',
    region_name: 'Plateaux',
    lat: 7.4240,
    lng: 1.4360,
    operational_status: 'Infrastructure hydroélectrique nationale répertoriée',
    status_source: 'Geodata Togo / CEB',
    is_demo: false,
    source_id: 'src-geodata-tg'
  },
  {
    name: 'Port Autonome de Lomé',
    category: 'infrastructure',
    subcategory: 'Infrastructure portuaire internationale',
    territory_code: 'PREF-GOL',
    region_name: 'Grand Lomé',
    lat: 6.1380,
    lng: 1.2810,
    operational_status: 'Infrastructure stratégique répertoriée',
    status_source: 'Geodata Togo',
    is_demo: false,
    source_id: 'src-geodata-tg'
  },
  {
    name: 'Aéroport International Gnassingbé Eyadéma',
    category: 'infrastructure',
    subcategory: 'Infrastructure aéroportuaire',
    territory_code: 'PREF-GOL',
    region_name: 'Grand Lomé',
    lat: 6.1656,
    lng: 1.2545,
    operational_status: 'Infrastructure stratégique répertoriée',
    status_source: 'Geodata Togo',
    is_demo: false,
    source_id: 'src-geodata-tg'
  },
  {
    name: 'Aéroport International de Niamtougou',
    category: 'infrastructure',
    subcategory: 'Infrastructure aéroportuaire',
    territory_code: 'PREF-DOU',
    region_name: 'Kara',
    lat: 9.7673,
    lng: 1.0912,
    operational_status: 'Infrastructure répertoriée',
    status_source: 'Geodata Togo',
    is_demo: false,
    source_id: 'src-geodata-tg'
  },
  {
    name: 'Parc National de la Kéran',
    category: 'infrastructure',
    subcategory: 'Aire protégée & bassin versant Oti',
    territory_code: 'PREF-KER',
    region_name: 'Kara',
    lat: 10.0500,
    lng: 0.9000,
    operational_status: 'Aire protégée répertoriée',
    status_source: 'Geodata Togo',
    is_demo: false,
    source_id: 'src-geodata-tg'
  }
];

export function buildIndicatorsSeed(): IndicatorSeed[] {
  const list: IndicatorSeed[] = [];

  for (const t of TERRITORIES_SEED) {
    // 1. Official RGPH-5 Population
    list.push({
      territory_code: t.code,
      category: 'population',
      key: 'population_totale',
      label: 'Population totale (RGPH-5)',
      value_numeric: t.population_total,
      value_text: `${t.population_total.toLocaleString('fr-FR')} habitants`,
      unit: 'habitants',
      year: '2022',
      source_id: 'src-inseed-rgph5',
      is_demo: false,
      limits: t.data_limits
    });

    if (t.population_male !== null && t.population_female !== null) {
      list.push({
        territory_code: t.code,
        category: 'population',
        key: 'repartition_sexe',
        label: 'Répartition Femmes / Hommes (RGPH-5)',
        value_numeric: Math.round((t.population_female / t.population_total) * 1000) / 10,
        value_text: `${t.population_female.toLocaleString('fr-FR')} femmes (${((t.population_female / t.population_total) * 100).toFixed(1)}%) · ${t.population_male.toLocaleString('fr-FR')} hommes`,
        unit: '% femmes',
        year: '2022',
        source_id: 'src-inseed-rgph5',
        is_demo: false,
        limits: 'Ventilation publiée au niveau régional dans la synthèse RGPH-5.'
      });
    }

    if (t.area_km2 !== null && t.area_km2 > 0) {
      const popForDensity = t.code === 'REG-MAR' ? 2188376 + 1346615 : t.population_total;
      const density = Math.round((popForDensity / t.area_km2) * 10) / 10;
      list.push({
        territory_code: t.code,
        category: 'population',
        key: 'densite_population',
        label: t.code === 'REG-MAR' ? 'Densité (Maritime + Grand Lomé)' : 'Densité estimée de population',
        value_numeric: density,
        value_text: `${density.toLocaleString('fr-FR')} hab./km² (superficie ~${t.area_km2.toLocaleString('fr-FR')} km²)`,
        unit: 'hab./km²',
        year: '2022',
        source_id: 'src-inseed-rgph5',
        is_demo: false,
        limits: t.code === 'REG-MAR'
          ? 'Superficie agrégée Maritime + Grand Lomé (~6 280 km²).'
          : 'Calculée à partir des superficies indicatives consolidées.'
      });
    } else {
      list.push({
        territory_code: t.code,
        category: 'population',
        key: 'densite_population',
        label: 'Densité de population',
        value_numeric: null,
        value_text: 'Donnée non disponible',
        unit: 'hab./km²',
        year: '2022',
        source_id: 'src-inseed-rgph5',
        is_demo: false,
        limits: 'Superficie officielle exacte de la préfecture non disponible dans le jeu local vérifié.'
      });
    }

    // 2. Énergie
    if (t.electricity_access_pct !== null) {
      list.push({
        territory_code: t.code,
        category: 'energie',
        key: 'acces_electricite',
        label: 'Taux d’accès à l’électricité',
        value_numeric: t.electricity_access_pct,
        value_text: `~${t.electricity_access_pct}% (${t.electricity_scope})`,
        unit: '%',
        year: '2024',
        source_id: 'src-energie-tg',
        is_demo: false,
        limits: t.electricity_scope
      });
    } else {
      list.push({
        territory_code: t.code,
        category: 'energie',
        key: 'acces_electricite',
        label: 'Taux d’accès à l’électricité (préfecture)',
        value_numeric: null,
        value_text: 'Donnée non disponible',
        unit: '%',
        year: '2024',
        source_id: 'src-energie-tg',
        is_demo: false,
        limits: `${t.electricity_scope}. Import CSV préfectoral requis depuis opendata.gouv.tg.`
      });
    }

    // 3. Risques inondation (FSI / FRI) — strictement marqués DÉMONSTRATION ou Donnée non disponible
    // On fournit des valeurs de démonstration sur les 6 régions et chefs-lieux principaux pour illustrer le module Risques,
    // clairement marquées "DÉMONSTRATION — valeur fictive", et "Donnée non disponible" ailleurs.
    const demoRiskMap: Record<string, { fsi: number; fri: number }> = {
      'REG-GL': { fsi: 0.78, fri: 0.84 },
      'REG-MAR': { fsi: 0.74, fri: 0.76 },
      'REG-PLA': { fsi: 0.42, fri: 0.39 },
      'REG-CEN': { fsi: 0.46, fri: 0.44 },
      'REG-KAR': { fsi: 0.51, fri: 0.48 },
      'REG-SAV': { fsi: 0.68, fri: 0.71 },
      'PREF-GOL': { fsi: 0.81, fri: 0.86 },
      'PREF-LACS': { fsi: 0.79, fri: 0.77 },
      'PREF-LAC': { fsi: 0.79, fri: 0.77 },
      'PREF-OTI': { fsi: 0.75, fri: 0.73 },
      'PREF-ZIO': { fsi: 0.64, fri: 0.62 }
    };

    if (demoRiskMap[t.code]) {
      const r = demoRiskMap[t.code];
      list.push({
        territory_code: t.code,
        category: 'risques',
        key: 'indice_fsi',
        label: 'Indice de susceptibilité aux inondations (FSI) [DÉMONSTRATION]',
        value_numeric: r.fsi,
        value_text: `${r.fsi.toFixed(2)} — DÉMONSTRATION — valeur fictive`,
        unit: 'indice (0-1)',
        year: 'DÉMONSTRATION',
        source_id: 'src-demo',
        is_demo: true,
        limits: 'DÉMONSTRATION — valeur fictive illustrative. Remplacer par la couche officielle AdapTogo / opendata.gouv.tg.'
      });
      list.push({
        territory_code: t.code,
        category: 'risques',
        key: 'indice_fri',
        label: 'Indice de risque d’inondation (FRI) [DÉMONSTRATION]',
        value_numeric: r.fri,
        value_text: `${r.fri.toFixed(2)} — DÉMONSTRATION — valeur fictive`,
        unit: 'indice (0-1)',
        year: 'DÉMONSTRATION',
        source_id: 'src-demo',
        is_demo: true,
        limits: 'DÉMONSTRATION — valeur fictive illustrative. Remplacer par la couche officielle AdapTogo / opendata.gouv.tg.'
      });
    } else {
      list.push({
        territory_code: t.code,
        category: 'risques',
        key: 'indice_fsi',
        label: 'Indice de susceptibilité aux inondations (FSI)',
        value_numeric: null,
        value_text: 'Donnée non disponible',
        unit: 'indice (0-1)',
        year: '2023',
        source_id: 'src-adaptogo-risques',
        is_demo: false,
        limits: 'Donnée locale non importée ; consulter adapTogo.tg / opendata.gouv.tg.'
      });
    }

    // 4. Éducation / Santé / Agriculture (comptage des lieux répertoriés localement + mention sur couverture)
    const placeCountEdu = PLACES_SEED.filter(
      (p) => p.category === 'education' && (p.territory_code === t.code || (t.type === 'region' && p.region_name === t.region_name))
    ).length;
    const placeCountSante = PLACES_SEED.filter(
      (p) => p.category === 'sante' && (p.territory_code === t.code || (t.type === 'region' && p.region_name === t.region_name))
    ).length;
    const placeCountMarche = PLACES_SEED.filter(
      (p) => p.category === 'marche' && (p.territory_code === t.code || (t.type === 'region' && p.region_name === t.region_name))
    ).length;

    list.push({
      territory_code: t.code,
      category: 'education',
      key: 'etablissements_repertories',
      label: 'Établissements scolaires/universitaires répertoriés (échantillon local)',
      value_numeric: placeCountEdu > 0 ? placeCountEdu : null,
      value_text: placeCountEdu > 0
        ? `${placeCountEdu} établissement(s) majeur(s) géolocalisé(s) dans le socle initial`
        : 'Donnée non disponible (import complet MEPST requis)',
      unit: 'établissements',
      year: '2023',
      source_id: 'src-planif-edu',
      is_demo: false,
      limits: 'Couvre uniquement les grands pôles universitaires/lycées de référence du socle initial ; l’annuaire complet MEPST contient l’ensemble des écoles.'
    });

    list.push({
      territory_code: t.code,
      category: 'sante',
      key: 'formations_sanitaires_repertoriees',
      label: 'Formations sanitaires de référence (CHU / CHR répertoriés)',
      value_numeric: placeCountSante > 0 ? placeCountSante : null,
      value_text: placeCountSante > 0
        ? `${placeCountSante} CHU/CHR public(s) géolocalisé(s)`
        : 'Donnée non disponible (import complet USP/privé opendata.gouv.tg requis)',
      unit: 'formations sanitaires',
      year: '2024',
      source_id: 'src-geodata-tg',
      is_demo: false,
      limits: 'Seuls les CHU et CHR nationaux/régionaux vérifiés sont inclus par défaut ; les USP et cliniques privées nécessitent l’import CSV complet.'
    });

    list.push({
      territory_code: t.code,
      category: 'agriculture',
      key: 'marches_agricoles_repertories',
      label: 'Marchés agricoles majeurs répertoriés',
      value_numeric: placeCountMarche > 0 ? placeCountMarche : null,
      value_text: placeCountMarche > 0
        ? `${placeCountMarche} marché(s) majeur(s) géolocalisé(s)`
        : 'Donnée non disponible (import complet opendata.gouv.tg requis)',
      unit: 'marchés',
      year: '2024',
      source_id: 'src-opendata-tg',
      is_demo: false,
      limits: 'Les données exhaustives sur les exploitations et parcelles agricoles nécessitent l’importation du jeu de données dédié.'
    });
  }

  return list;
}
