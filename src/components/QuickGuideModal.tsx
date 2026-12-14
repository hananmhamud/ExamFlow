import { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  CalendarCheck2,
  GitFork,
  Play,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { Language, PortalSection } from '../types/examflow';
import { UI_TEXT } from '../utils/i18n';

interface QuickGuideModalProps {
  open: boolean;
  lang: Language;
  onClose: () => void;
  onNavigate: (section: PortalSection) => void;
}

export function QuickGuideModal({
  open,
  lang,
  onClose,
  onNavigate,
}: QuickGuideModalProps) {
  const [activeStep, setActiveStep] = useState(0);
  const t = UI_TEXT[lang];

  if (!open) return null;

  const steps: Array<{
    number: string;
    title: string;
    summary: string;
    detail: string;
    actionLabel: string;
    targetSection: PortalSection;
    icon: typeof Play;
    accentClass: string;
  }> = [
    {
      number: '01',
      title: t.guideStep1Title,
      summary: t.guideStep1Summary,
      detail: t.guideStep1Detail,
      actionLabel: t.guideStep1Cta,
      targetSection: 'workspace',
      icon: Play,
      accentClass: 'bg-indigo-50 text-[#4F46E5] dark:bg-indigo-950/60 dark:text-[#818CF8]',
    },
    {
      number: '02',
      title: t.guideStep2Title,
      summary: t.guideStep2Summary,
      detail: t.guideStep2Detail,
      actionLabel: t.guideStep2Cta,
      targetSection: 'graph',
      icon: GitFork,
      accentClass: 'bg-sky-50 text-[#0284C7] dark:bg-sky-950/60 dark:text-[#38BDF8]',
    },
    {
      number: '03',
      title: t.guideStep3Title,
      summary: t.guideStep3Summary,
      detail: t.guideStep3Detail,
      actionLabel: t.guideStep3Cta,
      targetSection: 'portal',
      icon: ShieldAlert,
      accentClass: 'bg-emerald-50 text-[#059669] dark:bg-emerald-950/60 dark:text-[#34D399]',
    },
  ];

  const current = steps[activeStep];
  const Icon = current.icon;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.guideTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] shadow-2xl dark:border-slate-700/80 dark:bg-[#111827]/95 dark:backdrop-blur-md"
      >
        <div className="h-1 w-full bg-gradient-to-r from-[#4F46E5] via-[#0EA5E9] to-[#10B981]" />

        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#C3D2EC] px-6 py-5 dark:border-slate-800">
          <div>
            <p className="text-xs font-semibold text-[#4F46E5] dark:text-[#38BDF8]">
              {t.guideKicker}
            </p>
            <h2 className="font-display mt-1 text-xl font-bold text-slate-900 dark:text-white">
              {t.guideTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {t.guideSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="rounded-xl p-2 text-slate-500 transition-colors hover:bg-[#E2EAF9] hover:text-slate-800 cursor-pointer dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* 3-Step Selector Tabs */}
        <div className="grid grid-cols-1 gap-2.5 border-b border-[#C3D2EC] bg-[#E2EAF9] px-6 py-4 sm:grid-cols-3 dark:border-slate-800 dark:bg-[#090D16]/70">
          {steps.map((step, idx) => {
            const active = idx === activeStep;
            return (
              <button
                key={step.number}
                type="button"
                onClick={() => setActiveStep(idx)}
                className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all duration-150 cursor-pointer ${
                  active
                    ? 'border-[#4F46E5] bg-[#EFF4FD] shadow-xs dark:border-[#6366F1] dark:bg-[#111827]'
                    : 'border-transparent bg-transparent text-slate-600 hover:bg-[#EFF4FD]/70 dark:text-slate-400 dark:hover:bg-slate-800/40'
                }`}
              >
                <span className="font-mono text-[11px] font-bold text-[#4F46E5] dark:text-[#38BDF8]">
                  {lang === 'am' ? `ደረጃ ${step.number}` : `Step ${step.number}`}
                </span>
                <span className="mt-1 text-xs font-semibold text-slate-900 dark:text-white">
                  {step.title}
                </span>
              </button>
            );
          })}
        </div>

        {/* Active Step Walkthrough Content */}
        <div className="p-6">
          <div className="flex items-start gap-4">
            <div className={`rounded-xl p-3 shrink-0 ${current.accentClass}`}>
              <Icon className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {current.number}. {current.title}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {current.summary}
              </p>
              <p className="mt-3 rounded-xl border border-[#C3D2EC] bg-[#E2EAF9] p-3.5 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-[#090D16]/70 dark:text-slate-300">
                {current.detail}
              </p>
            </div>
          </div>
        </div>

        {/* Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#C3D2EC] bg-[#E2EAF9] px-6 py-4 dark:border-slate-800 dark:bg-[#090D16]/70">
          <div className="flex items-center gap-2">
            {activeStep > 0 && (
              <button
                type="button"
                onClick={() => setActiveStep((s) => s - 1)}
                className="rounded-xl border border-[#B8C7E8] bg-[#EFF4FD] px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-[#D7E2F7] cursor-pointer dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {lang === 'am' ? 'ቀዳሚ' : 'Previous'}
              </button>
            )}
            {activeStep < steps.length - 1 && (
              <button
                type="button"
                onClick={() => setActiveStep((s) => s + 1)}
                className="rounded-xl border border-[#B8C7E8] bg-[#EFF4FD] px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-[#D7E2F7] cursor-pointer dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {lang === 'am' ? 'ቀጣይ ደረጃ' : 'Next Step'}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-3.5 py-2 text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer dark:text-slate-400 dark:hover:text-white"
            >
              {lang === 'am' ? 'ዝጋ' : 'Close'}
            </button>
            <button
              type="button"
              onClick={() => {
                onNavigate(current.targetSection);
                onClose();
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#2563EB] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-all duration-150 hover:opacity-95 cursor-pointer dark:from-[#6366F1] dark:to-[#0EA5E9]"
            >
              <CalendarCheck2 className="h-3.5 w-3.5" />
              {current.actionLabel}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
