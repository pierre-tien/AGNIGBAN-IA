import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LogOut, Trash2, Heart, History, KeyRound, UserCheck } from 'lucide-react';
import { useAuth } from '../authContext';
import { apiFetch } from '../api';
import type { Language } from '../types';

const PROFESSIONS = [
  'Citoyen',
  'Élève / Étudiant',
  'Enseignant',
  'Chercheur',
  'Professionnel informatique',
  'ONG / Organisation',
  'Entrepreneur',
  'Collectivité territoriale',
  'Administration publique',
  'Acteur du développement'
];

export function AccountPage() {
  const {
    user,
    token,
    favorites,
    history,
    login,
    register,
    logout,
    updateProfile,
    deleteAccount,
    toggleFavorite,
    clearHistory
  } = useAuth();

  const [authTab, setAuthTab] = useState<'login' | 'register' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [profession, setProfession] = useState(PROFESSIONS[0]);
  const [prefLang, setPrefLang] = useState<Language>('fr');

  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetInfo, setResetInfo] = useState<string | null>(null);

  const [editName, setEditName] = useState(user?.full_name || '');
  const [editProfession, setEditProfession] = useState(user?.profession || PROFESSIONS[0]);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await login(email, password);
      setPassword('');
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Erreur de connexion.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await register({
        email,
        password,
        full_name: fullName,
        profession,
        preferred_lang: prefLang
      });
      setPassword('');
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Erreur lors de l’inscription.' });
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    setResetInfo(null);
    try {
      const res = await apiFetch<{ message: string; localResetToken?: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: resetEmail })
      });
      setResetInfo(res.message);
      if (res.localResetToken) {
        setResetToken(res.localResetToken);
      }
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Erreur.' });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token: resetToken, new_password: resetNewPassword })
      });
      setFeedback({ type: 'ok', text: 'Mot de passe réinitialisé. Vous pouvez maintenant vous connecter.' });
      setAuthTab('login');
      setResetNewPassword('');
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Jeton invalide.' });
    } finally {
      setBusy(false);
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await updateProfile({
        full_name: editName || user?.full_name,
        profession: editProfession || user?.profession
      });
      setFeedback({ type: 'ok', text: 'Profil mis à jour.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Erreur de mise à jour.' });
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await apiFetch(
        '/api/auth/change-password',
        { method: 'POST', body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }) },
        token
      );
      setCurrentPassword('');
      setNewPassword('');
      setFeedback({ type: 'ok', text: 'Mot de passe modifié avec succès.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Mot de passe actuel incorrect.' });
    } finally {
      setBusy(false);
    }
  };

  if (!user) {
    return (
      <div className="mx-auto w-full max-w-lg px-4 py-10">
        <div className="earth-card earth-enter rounded-2xl border p-6 space-y-5 shadow-md">
          <div className="flex items-center gap-3.5">
            <img
              src="/src/assets/images/agnigban_ia_logo_1795388531793.jpg"
              alt="Logo AGNIGBAN IA"
              referrerPolicy="no-referrer"
              className="h-12 w-12 rounded-xl object-cover ring-1 ring-amber-400/50 shrink-0"
            />
            <div>
              <h1 className="font-display text-2xl font-bold text-emerald-950 dark:text-white">
                Espace personnel AGNIGBAN IA
              </h1>
              <p className="mt-0.5 text-xs text-emerald-800/75 dark:text-emerald-200/75">
                Enregistrez vos territoires favoris et retrouvez l’historique de vos recherches.
              </p>
            </div>
          </div>

          <div className="flex gap-1 rounded-lg bg-emerald-100/70 p-1 dark:bg-[#071a13] border border-transparent dark:border-emerald-500/20">
            {(
              [
                ['login', 'Connexion'],
                ['register', 'Inscription'],
                ['forgot', 'Mot de passe oublié']
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setAuthTab(id);
                  setFeedback(null);
                }}
                className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors ${
                  authTab === id
                    ? 'bg-white text-emerald-950 shadow-sm dark:bg-emerald-700 dark:text-white'
                    : 'text-emerald-800/75 dark:text-emerald-200/75'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {feedback && (
            <div
              className={`rounded-lg p-3 text-xs ${
                feedback.type === 'err'
                  ? 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                  : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {authTab === 'login' && (
            <form onSubmit={handleLogin} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-200 mb-1">Adresse e-mail</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-emerald-900/15 bg-white px-3 py-2 text-sm dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-200 mb-1">Mot de passe</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-emerald-900/15 bg-white px-3 py-2 text-sm dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-emerald-700 py-2.5 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {busy ? 'Connexion…' : 'Se connecter'}
              </button>
            </form>
          )}

          {authTab === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-200 mb-1">Nom complet</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-lg border border-emerald-900/15 bg-white px-3 py-2 text-sm dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-200 mb-1">Adresse e-mail</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-emerald-900/15 bg-white px-3 py-2 text-sm dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-200 mb-1">
                  Statut ou profession
                </label>
                <select
                  value={profession}
                  onChange={(e) => setProfession(e.target.value)}
                  className="w-full rounded-lg border border-emerald-900/15 bg-white px-3 py-2 text-sm dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-white"
                >
                  {PROFESSIONS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-emerald-800/70 dark:text-emerald-200/70">
                  Sert uniquement à adapter l’expérience de consultation des données territoriales.
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-200 mb-1">Langue préférée</label>
                <select
                  value={prefLang}
                  onChange={(e) => setPrefLang(e.target.value as Language)}
                  className="w-full rounded-lg border border-emerald-900/15 bg-white px-3 py-2 text-sm dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-white"
                >
                  <option value="fr">Français</option>
                  <option value="en">English</option>
                  <option value="ee">Ewe (à valider)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-200 mb-1">
                  Mot de passe (8 caractères min.)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-emerald-900/15 bg-white px-3 py-2 text-sm dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-emerald-700 py-2.5 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {busy ? 'Création…' : 'Créer mon compte'}
              </button>
            </form>
          )}

          {authTab === 'forgot' && (
            <div className="space-y-4">
              <form onSubmit={handleForgot} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-200 mb-1">
                    E-mail du compte
                  </label>
                  <input
                    type="email"
                    required
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    className="w-full rounded-lg border border-emerald-900/15 bg-white px-3 py-2 text-sm dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg border border-emerald-900/15 bg-emerald-900 py-2 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-amber-500 dark:text-[#071a13] dark:hover:bg-amber-400"
                >
                  Générer un jeton de réinitialisation
                </button>
              </form>

              {resetInfo && (
                <div className="rounded-lg border border-emerald-900/15 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-emerald-200 space-y-1">
                  <p>{resetInfo}</p>
                  {resetToken && (
                    <p className="font-mono text-[11px] break-all">Jeton : {resetToken}</p>
                  )}
                </div>
              )}

              <form onSubmit={handleConfirmReset} className="space-y-3 border-t border-emerald-900/10 pt-3 dark:border-emerald-500/20">
                <div>
                  <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-200 mb-1">Jeton</label>
                  <input
                    type="text"
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    className="w-full rounded-lg border border-emerald-900/15 bg-white px-3 py-2 text-sm font-mono dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-200 mb-1">
                    Nouveau mot de passe (8 caractères min.)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={resetNewPassword}
                    onChange={(e) => setResetNewPassword(e.target.value)}
                    className="w-full rounded-lg border border-emerald-900/15 bg-white px-3 py-2 text-sm dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-emerald-700 py-2 text-xs font-semibold text-white hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                >
                  Valider le nouveau mot de passe
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 space-y-6">
      <div className="earth-enter flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-amber-400 font-semibold">
            <UserCheck className="h-4 w-4" />
            <span>{user.profession}</span>
          </div>
          <h1 className="font-display text-2xl font-bold text-emerald-950 dark:text-white mt-0.5">{user.full_name}</h1>
          <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75">{user.email}</p>
        </div>

        <button
          type="button"
          onClick={logout}
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-900/15 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-500/25 dark:bg-[#0d281e] dark:text-emerald-100 dark:hover:bg-emerald-900/40"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Déconnexion</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`rounded-lg p-3 text-xs ${
            feedback.type === 'err'
              ? 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300'
              : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="earth-enter-delay-1 grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Favorites */}
        <section className="earth-card rounded-xl border p-5 space-y-3">
          <div className="flex items-center gap-2 font-display text-base font-bold text-emerald-950 dark:text-white">
            <Heart className="h-4 w-4 text-emerald-700 dark:text-amber-400" />
            <span>Territoires favoris ({favorites.length})</span>
          </div>
          {favorites.length === 0 ? (
            <p className="text-xs text-emerald-800/70 dark:text-emerald-200/70">Aucun favori enregistré pour le moment.</p>
          ) : (
            <ul className="divide-y divide-emerald-900/10 dark:divide-emerald-500/15 text-sm">
              {favorites.map((fav) => (
                <li key={fav.territory_code} className="py-2 flex items-center justify-between gap-2">
                  <Link to={`/territoire/${fav.territory_code}`} className="font-medium hover:text-emerald-700 dark:hover:text-amber-300">
                    {fav.name} · <span className="text-xs text-emerald-800/70 dark:text-emerald-200/70">{fav.region_name}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => toggleFavorite(fav.territory_code)}
                    className="text-xs text-emerald-800/60 hover:text-red-500 dark:text-emerald-200/60"
                  >
                    Retirer
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Search History */}
        <section className="earth-card rounded-xl border p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-display text-base font-bold text-emerald-950 dark:text-white">
              <History className="h-4 w-4 text-emerald-700 dark:text-amber-400" />
              <span>Recherches récentes ({history.length})</span>
            </div>
            {history.length > 0 && (
              <button type="button" onClick={clearHistory} className="text-xs text-emerald-800/70 hover:text-red-500 dark:text-emerald-200/70">
                Effacer
              </button>
            )}
          </div>
          {history.length === 0 ? (
            <p className="text-xs text-emerald-800/70 dark:text-emerald-200/70">Aucune recherche enregistrée.</p>
          ) : (
            <ul className="divide-y divide-emerald-900/10 dark:divide-emerald-500/15 text-xs">
              {history.map((h) => (
                <li key={h.id} className="py-2 flex items-center justify-between gap-2">
                  <span className="font-medium text-emerald-950 dark:text-emerald-100">{h.query}</span>
                  {h.territory_code && (
                    <Link to={`/territoire/${h.territory_code}`} className="text-emerald-700 dark:text-amber-300 hover:underline">
                      {h.territory_name || h.territory_code}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Edit Profile */}
        <section className="earth-card rounded-xl border p-5 space-y-4">
          <h2 className="font-display text-base font-bold text-emerald-950 dark:text-white">Modifier le profil</h2>
          <form onSubmit={handleProfileSave} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-200 mb-1">Nom complet</label>
              <input
                type="text"
                value={editName || user.full_name}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full rounded-lg border border-emerald-900/15 px-3 py-2 text-sm dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-200 mb-1">Profession</label>
              <select
                value={editProfession || user.profession}
                onChange={(e) => setEditProfession(e.target.value)}
                className="w-full rounded-lg border border-emerald-900/15 bg-white px-3 py-2 text-sm dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-white"
              >
                {PROFESSIONS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              Enregistrer
            </button>
          </form>
        </section>

        {/* Change Password & Account Deletion */}
        <section className="earth-card rounded-xl border p-5 space-y-5">
          <form onSubmit={handlePasswordChange} className="space-y-3">
            <div className="flex items-center gap-2 font-display text-base font-bold text-emerald-950 dark:text-white">
              <KeyRound className="h-4 w-4 text-emerald-700 dark:text-amber-400" />
              <span>Modifier le mot de passe</span>
            </div>
            <input
              type="password"
              required
              placeholder="Mot de passe actuel"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-lg border border-emerald-900/15 px-3 py-2 text-sm dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-white"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="Nouveau mot de passe (8 caractères min.)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-lg border border-emerald-900/15 px-3 py-2 text-sm dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-white"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg border border-emerald-900/15 bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-amber-500 dark:text-[#071a13] dark:hover:bg-amber-400"
            >
              Mettre à jour le mot de passe
            </button>
          </form>

          <div className="border-t border-emerald-900/10 pt-4 dark:border-emerald-500/15">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 hover:underline dark:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Supprimer mon compte</span>
              </button>
            ) : (
              <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-900/60 dark:bg-red-950/40">
                <p className="text-xs text-red-800 dark:text-red-300">
                  Confirmez-vous la suppression définitive de votre compte, favoris et historique ?
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={deleteAccount}
                    className="rounded-md bg-red-700 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Confirmer la suppression
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="rounded-md border border-emerald-900/20 bg-white px-3 py-1.5 text-xs text-emerald-900 dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-emerald-200"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
