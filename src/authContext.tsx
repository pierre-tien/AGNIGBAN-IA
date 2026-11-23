import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiFetch } from './api';
import type { User, FavoriteItem, HistoryItem, Language } from './types';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  favorites: FavoriteItem[];
  history: HistoryItem[];
  login: (email: string, password: string) => Promise<void>;
  setSession: (nextToken: string, nextUser: User) => void;
  register: (payload: {
    email: string;
    password: string;
    full_name: string;
    profession: string;
    preferred_lang: Language;
  }) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (payload: { full_name?: string; profession?: string; preferred_lang?: Language }) => Promise<void>;
  deleteAccount: () => Promise<void>;
  toggleFavorite: (territoryCode: string) => Promise<void>;
  isFavorite: (territoryCode: string) => boolean;
  recordSearch: (query: string, territoryCode?: string) => Promise<void>;
  clearHistory: () => Promise<void>;
  refreshUserData: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Token kept strictly in React memory (never localStorage or sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [favorites, setFavorites] = useState<FavoriteItem[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);

  const refreshUserData = useCallback(async (activeToken?: string | null) => {
    const t = activeToken ?? token;
    if (!t) {
      setFavorites([]);
      setHistory([]);
      return;
    }
    try {
      const [favRes, histRes] = await Promise.all([
        apiFetch<{ favorites: FavoriteItem[] }>('/api/favorites', {}, t),
        apiFetch<{ history: HistoryItem[] }>('/api/history', {}, t)
      ]);
      setFavorites(favRes.favorites);
      setHistory(histRes.history);
    } catch {
      // Ignore transient errors
    }
  }, [token]);

  useEffect(() => {
    if (token) {
      refreshUserData(token);
    } else {
      setFavorites([]);
      setHistory([]);
    }
  }, [token, refreshUserData]);

  const login = async (email: string, password: string) => {
    const data = await apiFetch<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
    setToken(data.token);
    setUser(data.user);
    await refreshUserData(data.token);
  };

  const setSession = (nextToken: string, nextUser: User) => {
    setToken(nextToken);
    setUser(nextUser);
    refreshUserData(nextToken);
  };

  const register = async (payload: {
    email: string;
    password: string;
    full_name: string;
    profession: string;
    preferred_lang: Language;
  }) => {
    const data = await apiFetch<{ token: string; user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    setToken(data.token);
    setUser(data.user);
    await refreshUserData(data.token);
  };

  const logout = async () => {
    if (token) {
      await apiFetch('/api/auth/logout', { method: 'POST' }, token).catch(() => {});
    }
    setToken(null);
    setUser(null);
    setFavorites([]);
    setHistory([]);
  };

  const updateProfile = async (payload: { full_name?: string; profession?: string; preferred_lang?: Language }) => {
    if (!token) return;
    const data = await apiFetch<{ user: User }>(
      '/api/auth/me',
      { method: 'PATCH', body: JSON.stringify(payload) },
      token
    );
    setUser(data.user);
  };

  const deleteAccount = async () => {
    if (!token) return;
    await apiFetch('/api/auth/me', { method: 'DELETE' }, token);
    setToken(null);
    setUser(null);
    setFavorites([]);
    setHistory([]);
  };

  const isFavorite = (territoryCode: string) => favorites.some((f) => f.territory_code === territoryCode);

  const toggleFavorite = async (territoryCode: string) => {
    if (!token) {
      throw new Error('Veuillez vous connecter pour enregistrer des territoires favoris.');
    }
    if (isFavorite(territoryCode)) {
      await apiFetch(`/api/favorites/${encodeURIComponent(territoryCode)}`, { method: 'DELETE' }, token);
    } else {
      await apiFetch('/api/favorites', { method: 'POST', body: JSON.stringify({ territory_code: territoryCode }) }, token);
    }
    await refreshUserData(token);
  };

  const recordSearch = async (query: string, territoryCode?: string) => {
    if (!token || !query.trim()) return;
    await apiFetch(
      '/api/history',
      { method: 'POST', body: JSON.stringify({ query: query.trim(), territory_code: territoryCode || null }) },
      token
    ).catch(() => {});
    await refreshUserData(token);
  };

  const clearHistory = async () => {
    if (!token) return;
    await apiFetch('/api/history', { method: 'DELETE' }, token);
    setHistory([]);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        favorites,
        history,
        login,
        setSession,
        register,
        logout,
        updateProfile,
        deleteAccount,
        toggleFavorite,
        isFavorite,
        recordSearch,
        clearHistory,
        refreshUserData
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth doit être utilisé dans AuthProvider');
  return ctx;
}
