import React, { useState, useEffect } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Menu, X, Sun, Leaf, Globe, UserCheck, LogIn, Bell } from 'lucide-react';
import { useI18n } from '../i18n';
import { useAuth } from '../authContext';
import { usePlatformConfig } from '../platformConfigContext';
import type { Language } from '../types';

export function Layout({ children }: { children: React.ReactNode }) {
  const { lang, setLang, t } = useI18n();
  const { user } = useAuth();
  const { config, announcements, versions } = usePlatformConfig();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [earthDark, setEarthDark] = useState(config.design.default_theme !== 'light');

  useEffect(() => {
    const root = document.documentElement;
    if (earthDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [earthDark]);

  const design = config.design;

  const navLinks = [
    { to: '/', label: lang === 'fr' ? design.nav_labels.map : t('navMap') },
    { to: '/territoires', label: lang === 'fr' ? design.nav_labels.territories : t('navTerritories') },
    { to: '/comparateur', label: lang === 'fr' ? design.nav_labels.compare : t('navCompare') },
    { to: '/assistant', label: lang === 'fr' ? design.nav_labels.assistant : t('navAssistant') },
    { to: '/sources', label: lang === 'fr' ? design.nav_labels.sources : t('navSources') }
  ];

  return (
    <div
      style={{ fontFamily: `'${design.font_family}', ui-sans-serif, system-ui, sans-serif` }}
      className="relative min-h-screen flex flex-col text-[#0c261c] dark:text-[#edf6f1]"
    >
      {/* Translucent Terre Vert Topographic Background Image + Forest-Green Atmospheric Scrim */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      >
        <img
          src="/src/assets/images/terre_verte_backdrop_1795389461668.jpg"
          alt=""
          referrerPolicy="no-referrer"
          style={{ opacity: earthDark ? design.bg_overlay_opacity : Math.min(design.bg_overlay_opacity, 0.1) }}
          className="h-full w-full object-cover transition-opacity duration-300"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#eaf3ed]/70 via-transparent to-[#dcebe1]/85 dark:from-[#03120c]/75 dark:via-[#061c14]/45 dark:to-[#03120c]/90" />
      </div>

      {/* Strict 3-zone Top Bar Contract */}
      <header className="earth-header-glass sticky top-0 z-40 border-b border-emerald-900/15 dark:border-emerald-500/20">
        <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between gap-6 px-4 sm:px-6">
          {/* Zone 1: Custom AGNIGBAN IA Logo + Brand Wordmark */}
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-[#0c261c] dark:text-[#f2faf5] whitespace-nowrap shrink-0 group"
          >
            <img
              src={design.logo_url || '/src/assets/images/agnigban_ia_logo_1795388531793.jpg'}
              alt={`Logo ${design.site_name}`}
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-lg object-cover ring-1 ring-amber-500/50 shadow-sm transition-transform duration-200 group-hover:scale-105"
            />
            <span>{design.site_name || t('brand')}</span>
          </Link>

          {/* Zone 2: 5 concise single-line text nav links */}
          <nav aria-label="Navigation principale" className="hidden md:flex items-center gap-6">
            {navLinks.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1.5 border-b-2 ${
                    isActive
                      ? 'border-emerald-700 text-emerald-900 dark:border-amber-400 dark:text-amber-300'
                      : 'border-transparent text-emerald-950/70 hover:text-emerald-950 dark:text-emerald-100/80 dark:hover:text-white'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          {/* Zone 3: 1 primary action + mobile menu trigger */}
          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/compte"
              style={{ backgroundColor: design.button_color }}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-emerald-500 whitespace-nowrap shrink-0"
            >
              {user ? <UserCheck className="h-3.5 w-3.5" /> : <LogIn className="h-3.5 w-3.5" />}
              <span>{user ? user.full_name.split(' ')[0] : t('loginBtn')}</span>
            </Link>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label="Menu"
              className="inline-flex md:hidden items-center justify-center rounded-lg border border-emerald-900/20 p-2 text-emerald-900 dark:border-emerald-500/25 dark:text-emerald-100"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile navigation drawer */}
        {mobileOpen && (
          <div className="border-t border-emerald-900/15 bg-white/95 px-4 py-3 md:hidden dark:border-emerald-500/20 dark:bg-[#071f16]/95 backdrop-blur-lg">
            <nav className="flex flex-col gap-2">
              {navLinks.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `rounded-lg px-3 py-2 text-sm font-medium ${
                      isActive
                        ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/60 dark:text-amber-300'
                        : 'text-emerald-950/80 hover:bg-emerald-50 dark:text-emerald-100/80 dark:hover:bg-emerald-900/40'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              <Link
                to="/compte"
                onClick={() => setMobileOpen(false)}
                className="mt-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-emerald-700 to-emerald-600 px-3 py-2 text-sm font-semibold text-white"
              >
                {user ? t('accountBtn') : t('loginBtn')}
              </Link>
            </nav>
          </div>
        )}
      </header>

      {/* Optional Admin-published Info Banner */}
      {design.banner_enabled && design.banner_text && (
        <div className="relative z-20 border-b border-amber-400/40 bg-amber-50 px-4 py-1.5 text-center text-xs font-medium text-amber-950 dark:bg-[#0c2d20] dark:text-amber-200">
          {design.banner_text}
        </div>
      )}

      {/* Workspace utility strip (Slogan, Notifications/Updates, Language switcher, Theme switch) */}
      <div className="relative z-20 border-b border-emerald-900/10 bg-[#e3efe7]/75 backdrop-blur-md dark:border-emerald-500/15 dark:bg-[#072017]/75">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-1.5 sm:px-6 text-xs">
          <p className="text-emerald-900/75 dark:text-emerald-200/80 truncate max-w-xl font-medium">
            {lang === 'fr' ? design.slogan : t('slogan')}
          </p>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Notification & Version Center Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 rounded-md border border-emerald-900/15 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-500/25 dark:bg-[#061811]/85 dark:text-emerald-100"
              >
                <Bell className="h-3.5 w-3.5 text-amber-500" />
                <span className="hidden sm:inline">Nouveautés</span>
                {announcements.length > 0 && (
                  <span className="rounded bg-emerald-700 px-1.5 py-0.2 text-[10px] text-white">
                    {announcements.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="earth-card absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border p-4 shadow-2xl z-50 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-xs font-bold text-emerald-950 dark:text-white">
                      Centre de notifications & versions
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-[11px] text-emerald-800/70 dark:text-emerald-200/70 hover:underline"
                    >
                      Fermer
                    </button>
                  </div>

                  {announcements.length > 0 && (
                    <div className="space-y-2 max-h-44 overflow-y-auto">
                      {announcements.map((a) => (
                        <div
                          key={a.id}
                          className="rounded-lg border border-emerald-900/10 bg-white/75 p-2.5 dark:border-emerald-500/20 dark:bg-[#061811]"
                        >
                          <div className="text-[11px] font-bold text-emerald-950 dark:text-amber-300">{a.title}</div>
                          <p className="mt-0.5 text-[11px] text-emerald-800/80 dark:text-emerald-200/80">{a.message}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {versions.length > 0 && (
                    <div className="border-t border-emerald-900/10 pt-2 dark:border-emerald-500/20">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-800/70 dark:text-emerald-200/70 mb-1">
                        Dernière version publiée
                      </div>
                      <div className="text-[11px] font-semibold text-emerald-950 dark:text-white">
                        v{versions[0].version_number} — {versions[0].title}
                      </div>
                      <p className="text-[10px] text-emerald-800/75 dark:text-emerald-200/75 mt-0.5">
                        {versions[0].new_features}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-1 rounded-md border border-emerald-900/15 bg-white/80 p-0.5 dark:border-emerald-500/25 dark:bg-[#061811]/85">
              <Globe className="ml-1.5 mr-0.5 h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              {(['fr', 'en', 'ee'] as Language[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`rounded px-2 py-0.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    lang === code
                      ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                      : 'text-emerald-900/70 hover:text-emerald-950 dark:text-emerald-200/75 dark:hover:text-white'
                  }`}
                >
                  {code.toUpperCase()}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setEarthDark((d) => !d)}
              aria-label={earthDark ? 'Passer au thème clair botanique' : 'Passer au thème Terre Vert'}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-900/15 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-emerald-900 transition-colors hover:bg-emerald-50 dark:border-emerald-500/25 dark:bg-[#061811]/85 dark:text-emerald-100 dark:hover:bg-emerald-900/50 whitespace-nowrap shrink-0"
            >
              {earthDark ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-400" />
                  <span>Clair</span>
                </>
              ) : (
                <>
                  <Leaf className="h-3.5 w-3.5 text-emerald-700" />
                  <span>Terre Vert</span>
                </>
              )}
            </button>
          </div>
        </div>

        {lang === 'ee' && (
          <div className="border-t border-amber-300/60 bg-amber-50 px-4 py-1.5 text-center text-xs font-medium text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/60 dark:text-amber-200">
            {t('eweNotice')}
          </div>
        )}
      </div>

      <main className="relative z-10 flex-1 flex flex-col">{children}</main>
    </div>
  );
}
