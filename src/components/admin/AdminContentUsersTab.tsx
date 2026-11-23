import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Megaphone, Tag, Trash2, Users, Search, ShieldAlert, UserCheck } from 'lucide-react';
import { apiFetch } from '../../api';
import { useAuth } from '../../authContext';
import { usePlatformConfig } from '../../platformConfigContext';
import type { Announcement, AppVersion, User } from '../../types';

export function AdminVersionsAnnouncementsTab() {
  const { token } = useAuth();
  const { refreshPlatformConfig } = usePlatformConfig();
  const qc = useQueryClient();

  const [vNumber, setVNumber] = useState('');
  const [vTitle, setVTitle] = useState('');
  const [vFeatures, setVFeatures] = useState('');
  const [vFixes, setVFixes] = useState('');

  const [aTitle, setATitle] = useState('');
  const [aMessage, setAMessage] = useState('');
  const [aCat, setACat] = useState<Announcement['category']>('new_feature');
  const [feedback, setFeedback] = useState<string | null>(null);

  const versionsQuery = useQuery({
    queryKey: ['admin-versions'],
    queryFn: () => apiFetch<{ versions: AppVersion[] }>('/api/admin/versions', {}, token)
  });

  const announcementsQuery = useQuery({
    queryKey: ['admin-announcements'],
    queryFn: () => apiFetch<{ announcements: Announcement[] }>('/api/admin/announcements', {}, token)
  });

  const handleAddVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    await apiFetch(
      '/api/admin/versions',
      {
        method: 'POST',
        body: JSON.stringify({
          version_number: vNumber,
          title: vTitle,
          new_features: vFeatures,
          fixes: vFixes,
          status: 'published'
        })
      },
      token
    );
    setVNumber('');
    setVTitle('');
    setVFeatures('');
    setVFixes('');
    setFeedback('Version et notes de mise à jour publiées dans le Centre de notifications.');
    qc.invalidateQueries({ queryKey: ['admin-versions'] });
    refreshPlatformConfig();
  };

  const handleAddAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    await apiFetch(
      '/api/admin/announcements',
      {
        method: 'POST',
        body: JSON.stringify({
          title: aTitle,
          message: aMessage,
          category: aCat,
          is_published: true
        })
      },
      token
    );
    setATitle('');
    setAMessage('');
    setFeedback('Annonce publiée pour les utilisateurs.');
    qc.invalidateQueries({ queryKey: ['admin-announcements'] });
    refreshPlatformConfig();
  };

  const toggleAnnouncement = async (a: Announcement) => {
    await apiFetch(
      `/api/admin/announcements/${a.id}`,
      { method: 'PUT', body: JSON.stringify({ is_published: a.is_published !== 1 }) },
      token
    );
    qc.invalidateQueries({ queryKey: ['admin-announcements'] });
    refreshPlatformConfig();
  };

  const deleteAnnouncement = async (id: number) => {
    await apiFetch(`/api/admin/announcements/${id}`, { method: 'DELETE' }, token);
    qc.invalidateQueries({ queryKey: ['admin-announcements'] });
    refreshPlatformConfig();
  };

  const deleteVersion = async (id: number) => {
    await apiFetch(`/api/admin/versions/${id}`, { method: 'DELETE' }, token);
    qc.invalidateQueries({ queryKey: ['admin-versions'] });
    refreshPlatformConfig();
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900 dark:bg-emerald-900/45 dark:text-emerald-100">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Announcements */}
        <div className="earth-card rounded-xl border p-5 space-y-4">
          <h3 className="font-display text-base font-bold text-emerald-950 dark:text-white flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-emerald-600 dark:text-amber-400" />
            <span>Annonces & Centre de notifications utilisateur</span>
          </h3>

          <form onSubmit={handleAddAnnouncement} className="space-y-2.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                required
                value={aTitle}
                onChange={(e) => setATitle(e.target.value)}
                placeholder="Titre de l’annonce"
                className="rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
              />
              <select
                value={aCat}
                onChange={(e) => setACat(e.target.value as Announcement['category'])}
                className="rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
              >
                <option value="new_feature">Nouvelle fonctionnalité</option>
                <option value="major_update">Mise à jour majeure</option>
                <option value="new_data_source">Nouvelle source de données</option>
                <option value="bug_fix">Correction de bug</option>
                <option value="maintenance">Maintenance</option>
              </select>
            </div>
            <textarea
              required
              rows={2}
              value={aMessage}
              onChange={(e) => setAMessage(e.target.value)}
              placeholder="Message factuel à afficher aux utilisateurs…"
              className="w-full rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
            />
            <button type="submit" className="rounded-lg bg-emerald-700 px-3.5 py-2 font-semibold text-white hover:bg-emerald-600">
              Publier l’annonce
            </button>
          </form>

          <div className="space-y-2 max-h-72 overflow-y-auto pt-2">
            {(announcementsQuery.data?.announcements ?? []).map((a) => (
              <div
                key={a.id}
                className="rounded-lg border border-emerald-900/15 bg-white/75 p-3 text-xs dark:border-emerald-500/20 dark:bg-[#061811]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-emerald-950 dark:text-white">{a.title}</div>
                    <div className="text-[11px] text-emerald-800/75 dark:text-emerald-200/75 mt-0.5">{a.message}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleAnnouncement(a)}
                      className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                        a.is_published === 1 ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {a.is_published === 1 ? 'Publiée' : 'Masquée'}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteAnnouncement(a.id)}
                      className="rounded p-1 text-red-700 hover:bg-red-50 dark:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Versions & Changelog */}
        <div className="earth-card rounded-xl border p-5 space-y-4">
          <h3 className="font-display text-base font-bold text-emerald-950 dark:text-white flex items-center gap-2">
            <Tag className="h-4 w-4 text-emerald-600 dark:text-amber-400" />
            <span>Versions & Journal des évolutions</span>
          </h3>

          <form onSubmit={handleAddVersion} className="space-y-2.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                required
                value={vNumber}
                onChange={(e) => setVNumber(e.target.value)}
                placeholder="Version (ex. 2.1.0)"
                className="rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
              />
              <input
                required
                value={vTitle}
                onChange={(e) => setVTitle(e.target.value)}
                placeholder="Titre de version"
                className="sm:col-span-2 rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
              />
            </div>
            <textarea
              required
              rows={2}
              value={vFeatures}
              onChange={(e) => setVFeatures(e.target.value)}
              placeholder="Nouvelles fonctionnalités réelles…"
              className="w-full rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
            />
            <input
              value={vFixes}
              onChange={(e) => setVFixes(e.target.value)}
              placeholder="Corrections apportées (facultatif)"
              className="w-full rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
            />
            <button type="submit" className="rounded-lg bg-emerald-700 px-3.5 py-2 font-semibold text-white hover:bg-emerald-600">
              Enregistrer la version
            </button>
          </form>

          <div className="space-y-2 max-h-72 overflow-y-auto pt-2">
            {(versionsQuery.data?.versions ?? []).map((v) => (
              <div
                key={v.id}
                className="rounded-lg border border-emerald-900/15 bg-white/75 p-3 text-xs dark:border-emerald-500/20 dark:bg-[#061811]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-emerald-950 dark:text-white">
                      v{v.version_number} — {v.title}
                    </div>
                    <div className="text-[11px] text-emerald-800/80 dark:text-emerald-200/80 mt-0.5">{v.new_features}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteVersion(v.id)}
                    className="rounded p-1 text-red-700 hover:bg-red-50 dark:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AdminUsersTab() {
  const { token, user: currentUser } = useAuth();
  const qc = useQueryClient();

  const [q, setQ] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [error, setError] = useState<string | null>(null);

  const usersQuery = useQuery({
    queryKey: ['admin-users', q, roleFilter],
    queryFn: () => {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (roleFilter) params.set('role', roleFilter);
      return apiFetch<{ users: User[] }>(`/api/admin/users?${params.toString()}`, {}, token);
    }
  });

  const handleRoleChange = async (id: number, role: string) => {
    setError(null);
    try {
      await apiFetch(`/api/admin/users/${id}/role`, { method: 'PATCH', body: JSON.stringify({ role }) }, token);
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Modification de rôle refusée.');
    }
  };

  const handleStatusToggle = async (id: number, currentActive: number | undefined) => {
    setError(null);
    try {
      await apiFetch(
        `/api/admin/users/${id}/status`,
        { method: 'PATCH', body: JSON.stringify({ is_active: currentActive === 0 }) },
        token
      );
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action refusée.');
    }
  };

  const users = usersQuery.data?.users ?? [];

  return (
    <div className="earth-card rounded-xl border p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-bold text-emerald-950 dark:text-white flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-600 dark:text-amber-400" />
            <span>Gestion des utilisateurs & Contrôle d’accès RBAC</span>
          </h3>
          <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75 mt-0.5">
            La profession déclarée à l’inscription personnalise l’expérience sans jamais accorder de rôle administrateur.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-emerald-700/60" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Rechercher e-mail, nom, statut…"
              className="rounded-lg border border-emerald-900/15 bg-white/80 pl-8 pr-3 py-1.5 dark:border-emerald-500/25 dark:bg-[#051610]"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="rounded-lg border border-emerald-900/15 bg-white/80 px-2.5 py-1.5 dark:border-emerald-500/25 dark:bg-[#051610]"
          >
            <option value="">Tous les rôles</option>
            <option value="super_admin">super_admin</option>
            <option value="data_admin">data_admin</option>
            <option value="content_admin">content_admin</option>
            <option value="tech_admin">tech_admin</option>
            <option value="user">user</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-400/50 bg-red-50 px-3 py-2 text-xs text-red-900 dark:bg-red-950/50 dark:text-red-200">
          {error}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-emerald-900/15 dark:border-emerald-500/20 text-emerald-800/75 dark:text-emerald-200/75">
            <tr>
              <th className="py-2 pr-3">Utilisateur</th>
              <th className="py-2 pr-3">Profession / Statut</th>
              <th className="py-2 pr-3">Rôle RBAC</th>
              <th className="py-2 pr-3">État</th>
              <th className="py-2">Actions (Super Admin)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-emerald-900/10 dark:divide-emerald-500/15">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="py-2.5 pr-3">
                  <div className="font-semibold text-emerald-950 dark:text-white">{u.full_name}</div>
                  <div className="text-[11px] text-emerald-800/75 dark:text-emerald-200/75">{u.email}</div>
                </td>
                <td className="py-2.5 pr-3">{u.profession}</td>
                <td className="py-2.5 pr-3">
                  <select
                    disabled={currentUser?.role !== 'super_admin' || u.id === currentUser?.id}
                    value={u.role}
                    onChange={(e) => handleRoleChange(u.id, e.target.value)}
                    className="rounded border border-emerald-900/20 bg-white px-2 py-1 text-[11px] font-semibold disabled:opacity-60 dark:border-emerald-500/30 dark:bg-[#051610]"
                  >
                    <option value="user">user</option>
                    <option value="data_admin">data_admin</option>
                    <option value="content_admin">content_admin</option>
                    <option value="tech_admin">tech_admin</option>
                    <option value="super_admin">super_admin</option>
                  </select>
                </td>
                <td className="py-2.5 pr-3">
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                      u.is_active !== 0
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200'
                        : 'bg-red-100 text-red-800 dark:bg-red-900/60 dark:text-red-200'
                    }`}
                  >
                    {u.is_active !== 0 ? 'Actif' : 'Suspendu'}
                  </span>
                </td>
                <td className="py-2.5">
                  {currentUser?.role === 'super_admin' && u.id !== currentUser?.id ? (
                    <button
                      type="button"
                      onClick={() => handleStatusToggle(u.id, u.is_active)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                        u.is_active !== 0
                          ? 'border border-red-400/50 text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-900/30'
                          : 'bg-emerald-700 text-white hover:bg-emerald-600'
                      }`}
                    >
                      {u.is_active !== 0 ? <ShieldAlert className="h-3 w-3" /> : <UserCheck className="h-3 w-3" />}
                      <span>{u.is_active !== 0 ? 'Suspendre' : 'Réactiver'}</span>
                    </button>
                  ) : (
                    <span className="text-[11px] text-emerald-800/50 dark:text-emerald-200/50">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
