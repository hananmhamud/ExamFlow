import { useState } from 'react';
import { BookOpen, Globe, Menu, X } from 'lucide-react';
import type { Language, PortalSection } from '../types/examflow';
import { UI_TEXT } from '../utils/i18n';

interface NavbarProps {
  activeSection: PortalSection;
  lang: Language;
  onToggleLang: (lang: Language) => void;
  onNavigate: (section: PortalSection) => void;
  onOpenQuickGuide: () => void;
}

export function Navbar({
  activeSection,
  lang,
  onToggleLang,
  onNavigate,
  onOpenQuickGuide,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const t = UI_TEXT[lang];

  const navItems: Array<{ id: PortalSection; label: string }> = [
    { id: 'overview', label: t.navOverview },
    { id: 'workspace', label: t.navWorkspace },
    { id: 'graph', label: t.navGraph },
    { id: 'benchmarks', label: t.navBenchmarks },
    { id: 'portal', label: t.navPortal },
  ];

  const handleSelect = (id: PortalSection) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  return (
    <header className="no-print border-b border-indigo-900/50 bg-gradient-to-r from-[#172554] via-[#1E1B4B] to-[#1E293B] text-white dark:border-slate-800/90 dark:from-[#0B1120] dark:via-[#111827] dark:to-[#0F172A]">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Custom Brand Emblem & Wordmark */}
        <button
          type="button"
          onClick={() => handleSelect('overview')}
          className="group inline-flex items-center gap-3 whitespace-nowrap shrink-0 cursor-pointer transition-opacity hover:opacity-90"
        >
          <svg
            width="34"
            height="34"
            viewBox="0 0 36 36"
            fill="none"
            aria-hidden="true"
            className="shrink-0 drop-shadow-xs transition-transform duration-200 group-hover:scale-[1.03]"
          >
            <defs>
              <linearGradient id="examflowLogoGrad" x1="2" y1="2" x2="34" y2="34" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#6366F1" />
                <stop offset="60%" stopColor="#2563EB" />
                <stop offset="100%" stopColor="#0EA5E9" />
              </linearGradient>
              <linearGradient id="examflowCheckGrad" x1="12" y1="19" x2="25" y2="26" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#34D399" />
                <stop offset="100%" stopColor="#10B981" />
              </linearGradient>
            </defs>
            <rect x="2" y="2" width="32" height="32" rx="9" fill="url(#examflowLogoGrad)" />
            <rect
              x="8.5"
              y="10.5"
              width="19"
              height="16.5"
              rx="3"
              stroke="white"
              strokeWidth="1.9"
              strokeOpacity="0.95"
            />
            <path d="M13 8V12M23 8V12" stroke="white" strokeWidth="2" strokeLinecap="round" />
            <path d="M8.5 15.5H27.5" stroke="white" strokeWidth="1.7" strokeOpacity="0.85" />
            <path
              d="M13.5 21.2L16.4 24L22.5 18.2"
              stroke="url(#examflowCheckGrad)"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="font-display text-lg font-extrabold tracking-tight text-white">
            Exam<span className="text-[#38BDF8]">Flow</span>
          </span>
        </button>

        {/* Zone 2: Clean Typography Nav Links */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-6 text-sm font-medium"
        >
          {navItems.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`relative py-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 ${
                  active
                    ? 'font-semibold text-[#38BDF8]'
                    : 'text-indigo-100/80 hover:text-white'
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[21px] h-[2px] rounded-full bg-gradient-to-r from-[#38BDF8] to-[#34D399]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Quick Guide, Language Switcher (EN | አማ) & Primary Action */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenQuickGuide}
            className="hidden md:inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-semibold text-indigo-50 transition-all duration-150 hover:border-sky-400/50 hover:bg-white/15 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#38BDF8]" />
            {t.quickGuide}
          </button>

          <div
            role="group"
            aria-label="Language switcher"
            className="inline-flex items-center rounded-xl border border-white/15 bg-slate-950/35 p-0.5"
          >
            <Globe className="ml-2 mr-1 h-3.5 w-3.5 text-indigo-200/80 hidden sm:inline-block" />
            <button
              type="button"
              onClick={() => onToggleLang('en')}
              className={`rounded-lg px-2 py-1 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                lang === 'en'
                  ? 'bg-[#2563EB] text-white shadow-xs'
                  : 'text-indigo-200 hover:text-white'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => onToggleLang('am')}
              className={`rounded-lg px-2 py-1 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                lang === 'am'
                  ? 'bg-[#2563EB] text-white shadow-xs'
                  : 'text-indigo-200 hover:text-white'
              }`}
            >
              አማ
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleSelect('workspace')}
            className="hidden sm:inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#0EA5E9] px-4 py-2 text-xs font-semibold text-white shadow-xs ring-1 ring-white/15 transition-all duration-150 hover:-translate-y-px hover:opacity-95 hover:shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.launchScheduler}
          </button>

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white lg:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-white/10 bg-[#172554] px-4 py-3 lg:hidden dark:border-slate-800 dark:bg-[#090D16]">
          <div className="flex flex-col gap-1">
            {navItems.map((item) => {
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm font-medium whitespace-nowrap ${
                    active
                      ? 'bg-white/15 text-[#38BDF8]'
                      : 'text-indigo-100 hover:bg-white/10'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                onOpenQuickGuide();
                setMobileOpen(false);
              }}
              className="mt-1 flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-left text-sm font-medium text-indigo-100"
            >
              <BookOpen className="h-4 w-4 text-[#38BDF8]" />
              {t.quickGuide}
            </button>
            <button
              type="button"
              onClick={() => handleSelect('workspace')}
              className="mt-2 w-full rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#0EA5E9] px-4 py-2.5 text-center text-sm font-semibold text-white"
            >
              {t.launchScheduler}
            </button>
          </div>
        </div>
      )}
    </header>
  );
}

