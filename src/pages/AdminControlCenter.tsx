import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard,
  Database,
  Layers,
  Palette,
  Megaphone,
  Users,
  Mic,
  Bot,
  FileSearch,
  ShieldCheck,
  ArrowLeft,
  Lock
} from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../authContext';
import { AdminOverviewTab, type DashboardPayload } from '../components/admin/AdminOverviewTab';
import { AdminDatasetsTab } from '../components/admin/AdminDatasetsTab';
import { AdminMapLayersTab, AdminDesignTab } from '../components/admin/AdminLayersDesignTab';
import { AdminVersionsAnnouncementsTab, AdminUsersTab } from '../components/admin/AdminContentUsersTab';
import { AdminVoiceTab, AdminAiTab, AdminAuditLogsTab } from '../components/admin/AdminVoiceAiAuditTab';
import type { User } from '../types';

type AdminTab =
  | 'overview'
  | 'datasets'
  | 'layers'
  | 'design'
  | 'content'
  | 'users'
  | 'voice'
  | 'ai'
  | 'audit';

const ADMIN_ROLES = ['super_admin', 'data_admin', 'content_admin', 'tech_admin'];

export function AdminControlCenter() {
  const { user, token, login, setSession } = useAuth();
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');

  // Login / Bootstrap states
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const bootstrapQuery = useQuery({
    queryKey: ['admin-bootstrap-status'],
    queryFn: () => apiFetch<{ hasSuperAdmin: boolean; passcodeRequired: boolean }>('/api/admin/bootstrap-status')
  });

  const isAdmin = Boolean(user && ADMIN_ROLES.includes(user.role));

  const dashboardQuery = useQuery({
    queryKey: ['admin-dashboard'],
    enabled: isAdmin && Boolean(token),
    queryFn: () => apiFetch<DashboardPayload>('/api/admin/dashboard', {}, token)
  });

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: User }>('/api/admin/bootstrap', {
        method: 'POST',
        body: JSON.stringify({
          email,
          password,
          full_name: fullName,
          profession: 'Administration publique',
          passcode: passcode || undefined
        })
      });
      setSession(res.token, res.user);
      qc.invalidateQueries({ queryKey: ['admin-bootstrap-status'] });
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Initialisation impossible.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      await login(email, password);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Connexion refusée.');
    } finally {
      setSubmitting(false);
    }
  };

  // Case 1: First-run Super Admin Setup (only when zero super_admin exists yet)
  if (bootstrapQuery.data && !bootstrapQuery.data.hasSuperAdmin && !isAdmin) {
    return (
      <div className="mx-auto max-w-lg px-4 py-10">
        <div className="earth-card rounded-2xl border p-6 space-y-4 shadow-xl">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-700 text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-emerald-950 dark:text-white">
                Initialisation du Centre de Contrôle
              </h1>
              <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75">
                Créez le premier compte Super Administrateur propriétaire (verrouillé automatiquement après création).
              </p>
            </div>
          </div>

          <form onSubmit={handleBootstrap} className="space-y-3 text-xs">
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nom complet du propriétaire"
              className="w-full rounded-lg border border-emerald-900/15 bg-white/85 px-3 py-2.5 dark:border-emerald-500/25 dark:bg-[#051610]"
            />
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="E-mail administrateur"
              className="w-full rounded-lg border border-emerald-900/15 bg-white/85 px-3 py-2.5 dark:border-emerald-500/25 dark:bg-[#051610]"
            />
            <input
              required
              type="password"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mot de passe robuste (8 caractères minimum)"
              className="w-full rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2.5 dark:border-emerald-500/25 dark:bg-[#051610]"
            />
            {bootstrapQuery.data.passcodeRequired && (
              <input
                required
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Code d’initialisation serveur (ADMIN_BOOTSTRAP_PASSCODE)"
                className="w-full rounded-lg border border-amber-500/40 bg-white/85 px-3 py-2.5 dark:bg-[#051610]"
              />
            )}
            {authError && (
              <div className="rounded-lg bg-red-50 p-2.5 text-red-900 dark:bg-red-950/50 dark:text-red-200">
                {authError}
              </div>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-emerald-700 py-2.5 font-semibold text-white hover:bg-emerald-600 disabled:opacity-60"
            >
              {submitting ? 'Création sécurisée…' : 'Activer mon compte Super Administrateur'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Case 2: Not authenticated or non-admin role -> Explicit RBAC Gate
  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-12">
        <div className="earth-card rounded-2xl border p-6 space-y-4 shadow-xl">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-800 text-amber-300">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-emerald-950 dark:text-white">
                AGNIGBAN IA — CONTROL CENTER
              </h1>
              <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75">
                Authentification administrateur requise (RBAC serveur).
              </p>
            </div>
          </div>

          <form onSubmit={handleAdminLogin} className="space-y-3 text-xs">
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="E-mail administrateur"
              className="w-full rounded-lg border border-emerald-900/15 bg-white/85 px-3 py-2.5 dark:border-emerald-500/25 dark:bg-[#051610]"
            />
            <input
              required
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mot de passe"
              className="w-full rounded-lg border border-emerald-900/15 bg-white/85 px-3 py-2.5 dark:border-emerald-500/25 dark:bg-[#051610]"
            />
            {authError && (
              <div className="rounded-lg bg-red-50 p-2.5 text-red-900 dark:bg-red-950/50 dark:text-red-200">
                {authError}
              </div>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-emerald-700 py-2.5 font-semibold text-white hover:bg-emerald-600"
            >
              {submitting ? 'Vérification…' : 'Accéder au Control Center'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12">
        <div className="earth-card rounded-2xl border border-red-400/40 p-6 text-center space-y-3">
          <Lock className="mx-auto h-9 w-9 text-red-600 dark:text-red-400" />
          <h1 className="font-display text-lg font-bold text-emerald-950 dark:text-white">
            Accès refusé (403)
          </h1>
          <p className="text-xs text-emerald-800/80 dark:text-emerald-200/80">
            Votre compte (<strong>{user.email}</strong>, rôle <code>{user.role}</code>) ne dispose pas d’un rôle administrateur.
            La profession choisie à l’inscription ne confère aucun droit d’administration.
          </p>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-600"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Retourner sur la plateforme publique</span>
          </Link>
        </div>
      </div>
    );
  }

  const tabs: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'Tableau de bord', icon: LayoutDashboard },
    { id: 'datasets', label: 'Données & Imports', icon: Database },
    { id: 'layers', label: 'Couches carte', icon: Layers },
    { id: 'design', label: 'Design & Identité', icon: Palette },
    { id: 'content', label: 'Versions & Annonces', icon: Megaphone },
    { id: 'users', label: 'Utilisateurs & Rôles', icon: Users },
    { id: 'voice', label: 'Assistant Vocal', icon: Mic },
    { id: 'ai', label: 'Assistant IA & RAG', icon: Bot },
    { id: 'audit', label: 'Journal d’Audit', icon: FileSearch }
  ];

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 sm:px-6 py-6 space-y-5">
      {/* Control Center Header */}
      <div className="earth-card rounded-2xl border p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-700 to-emerald-900 text-amber-300 shadow">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-amber-300">
              Plateforme de pilotage souveraine · Rôle : {user.role}
            </div>
            <h1 className="font-display text-xl font-bold text-emerald-950 dark:text-white">
              AGNIGBAN IA — CONTROL CENTER
            </h1>
          </div>
        </div>

        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-900/20 bg-white/80 px-3.5 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-50 dark:border-emerald-500/30 dark:bg-[#061811] dark:text-emerald-100 dark:hover:bg-emerald-900/50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Plateforme publique</span>
        </Link>
      </div>

      {/* Sidebar + Workspace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-5 items-start">
        <nav
          aria-label="Navigation Control Center"
          className="earth-card rounded-2xl border p-2.5 flex lg:flex-col gap-1 overflow-x-auto"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 text-left ${
                  active
                    ? 'bg-emerald-700 text-white shadow-sm'
                    : 'text-emerald-950/80 hover:bg-emerald-50 dark:text-emerald-100/80 dark:hover:bg-emerald-900/45'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-amber-300' : 'text-emerald-700 dark:text-emerald-400'}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="min-w-0">
          {activeTab === 'overview' && dashboardQuery.data && <AdminOverviewTab data={dashboardQuery.data} />}
          {activeTab === 'overview' && dashboardQuery.isLoading && (
            <div className="earth-card rounded-xl border p-6 text-xs">Chargement des métriques serveur réelles…</div>
          )}
          {activeTab === 'datasets' && <AdminDatasetsTab />}
          {activeTab === 'layers' && <AdminMapLayersTab />}
          {activeTab === 'design' && <AdminDesignTab />}
          {activeTab === 'content' && <AdminVersionsAnnouncementsTab />}
          {activeTab === 'users' && <AdminUsersTab />}
          {activeTab === 'voice' && <AdminVoiceTab />}
          {activeTab === 'ai' && <AdminAiTab />}
          {activeTab === 'audit' && <AdminAuditLogsTab />}
        </div>
      </div>
    </div>
  );
}
