import React, { createContext, useContext, useState } from 'react';
import type { Language } from './types';

const TRANSLATIONS: Record<Language, Record<string, string>> = {
  fr: {
    brand: 'AGNIGBAN IA',
    slogan: 'Comprendre chaque territoire. Mieux anticiper ses vulnérabilités.',
    navMap: 'Carte',
    navTerritories: 'Territoires',
    navCompare: 'Comparateur',
    navAssistant: 'Assistant',
    navSources: 'Sources',
    loginBtn: 'Connexion',
    accountBtn: 'Mon compte',
    searchPlaceholder: 'Rechercher une région, préfecture, localité ou infrastructure…',
    allCategories: 'Toutes catégories',
    loading: 'Chargement des données…',
    retry: 'Réessayer',
    noData: 'Donnée non disponible',
    demoLabel: 'DÉMONSTRATION — valeur fictive',
    eweNotice: '',
    textAlternative: 'Vue textuelle accessible',
    mapView: 'Vue carte interactive',
    exportCsv: 'Exporter CSV',
    exportPdf: 'Exporter en PDF',
    shareLink: 'Copier le lien',
    addFavorite: 'Ajouter aux favoris',
    removeFavorite: 'Retirer des favoris',
    compareAdd: 'Comparer',
    audioRead: 'Écouter la fiche',
    audioPause: 'Pause',
    audioResume: 'Reprendre',
    audioStop: 'Arrêter'
  },
  en: {
    brand: 'AGNIGBAN IA',
    slogan: 'Understand every territory. Better anticipate its vulnerabilities.',
    navMap: 'Map',
    navTerritories: 'Territories',
    navCompare: 'Compare',
    navAssistant: 'Assistant',
    navSources: 'Sources',
    loginBtn: 'Sign in',
    accountBtn: 'Account',
    searchPlaceholder: 'Search a region, prefecture, locality or facility…',
    allCategories: 'All categories',
    loading: 'Loading data…',
    retry: 'Retry',
    noData: 'Data not available',
    demoLabel: 'DEMONSTRATION — fictional value',
    eweNotice: '',
    textAlternative: 'Accessible text view',
    mapView: 'Interactive map view',
    exportCsv: 'Export CSV',
    exportPdf: 'Export PDF',
    shareLink: 'Copy link',
    addFavorite: 'Save favorite',
    removeFavorite: 'Remove favorite',
    compareAdd: 'Compare',
    audioRead: 'Listen to summary',
    audioPause: 'Pause',
    audioResume: 'Resume',
    audioStop: 'Stop'
  },
  ee: {
    brand: 'AGNIGBAN IA',
    slogan: 'Mía nya anyigba ɖesiaɖe nyuie. Mía dzra ɖo ɖe xaxawo ŋu.',
    navMap: 'Anyigbata',
    navTerritories: 'Nutowo',
    navCompare: 'Tsɔtsɔsɔ',
    navAssistant: 'Kpekpeɖeŋutɔ',
    navSources: 'Dzɔtsoƒewo',
    loginBtn: 'Ge ɖe eme',
    accountBtn: 'Nye kɔnta',
    searchPlaceholder: 'Di nuto, dugã alo dɔwɔƒe aɖe…',
    allCategories: 'Akpawo katã',
    loading: 'Le nyatakakawo xɔm…',
    retry: 'Gbugbɔ dze agbagba',
    noData: 'Nyatakaka meli o (Donnée non disponible)',
    demoLabel: 'DÉMONSTRATION — valeur fictive',
    eweNotice: 'Traduction en Ewe à valider par des locuteurs compétents. Synthèse vocale désactivée pour cette langue.',
    textAlternative: 'Nuŋɔŋlɔ me kpɔkpɔ (Accessibilité)',
    mapView: 'Anyigbata kpɔkpɔ',
    exportCsv: 'Ɖe CSV do goe',
    exportPdf: 'Ɖe PDF do goe',
    shareLink: 'Kɔpi ka la',
    addFavorite: 'Dzra ɖo',
    removeFavorite: 'Ɖee ɖa',
    compareAdd: 'Tsɔ sɔ kplii',
    audioRead: 'Audio désactivé en Ewe',
    audioPause: 'Pause',
    audioResume: 'Resume',
    audioStop: 'Stop'
  }
};

interface I18nContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'fr',
  setLang: () => {},
  t: (k) => k
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLang] = useState<Language>('fr');
  const t = (key: string) => TRANSLATIONS[lang]?.[key] ?? TRANSLATIONS.fr[key] ?? key;
  return <I18nContext.Provider value={{ lang, setLang, t }}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
