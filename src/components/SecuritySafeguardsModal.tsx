import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, Lock, ShieldCheck, Unlock, X } from 'lucide-react';
import type { Language } from '../types/examflow';
import type { AuthStatusState } from './CoordinatorAuthModal';

interface SecurityAuditEntry {
  id: string;
  action: string;
  actor: string;
  summary: string;
  timestamp: string;
}

interface SecuritySummary {
  databaseEngine: 'mysql' | 'local';
  databaseProvider?: 'tidb' | 'mysql' | 'local';
  databaseTls: boolean;
  coordinatorLockActive: boolean;
  parameterizedQueries: boolean;
  csvInjectionGuard: boolean;
  rateLimitingActive: boolean;
  sameOriginGuard: boolean;
  sessionAuthenticated: boolean;
  auditEvents: SecurityAuditEntry[];
}

interface SecuritySafeguardsModalProps {
  open: boolean;
  lang: Language;
  authStatus: AuthStatusState;
  authToken: string | null;
  onClose: () => void;
  onOpenAuthModal: () => void;
  onLogout: () => Promise<void>;
}

export function SecuritySafeguardsModal({
  open,
  lang,
  authStatus,
  authToken,
  onClose,
  onOpenAuthModal,
  onLogout,
}: SecuritySafeguardsModalProps) {
  const [summary, setSummary] = useState<SecuritySummary | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    fetch('/api/security/summary', {
      headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) setSummary(data as SecuritySummary);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, authToken, authStatus.authenticated]);

  if (!open) return null;

  const safeguards = [
    {
      label: lang === 'am' ? 'የዳታቤዝ TLS ምስጠራ' : 'Database TLS Transport',
      ok: summary?.databaseTls ?? false,
      detail:
        summary?.databaseProvider === 'tidb'
          ? 'TiDB Cloud Serverless connection encrypted via TLS 1.2+'
          : summary?.databaseEngine === 'mysql'
            ? 'MySQL database connection encrypted via TLS 1.2+'
            : 'Local fallback store active (configure MYSQL_* secrets for TiDB Cloud)',
    },
    {
      label: lang === 'am' ? 'የአስተባባሪ Scrypt ጥበቃ' : 'Coordinator Scrypt & Bearer Guard',
      ok: summary?.coordinatorLockActive ?? authStatus.authConfigured,
      detail: authStatus.bootstrapRequired
        ? 'First-run passcode ready to claim'
        : 'All schedule mutations require verified Bearer token',
    },
    {
      label: lang === 'am' ? 'Parameterized SQL መጠይቆች' : 'Parameterized SQL Queries',
      ok: summary?.parameterizedQueries ?? true,
      detail: 'All MySQL reads/writes use bound parameters & static identifiers',
    },
    {
      label: lang === 'am' ? 'CSV Formula-Injection መከላከያ' : 'CSV & ICS Injection Guard',
      ok: summary?.csvInjectionGuard ?? true,
      detail: 'Escapes spreadsheet formula prefixes and iCalendar control lines',
    },
    {
      label: lang === 'am' ? 'Rate Limiting እና Same-Origin' : 'Rate Limiting & Same-Origin Guard',
      ok: (summary?.rateLimitingActive ?? true) && (summary?.sameOriginGuard ?? true),
      detail: 'Sliding-window throttle on auth, solver, and preference endpoints',
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ExamFlow Security Safeguards"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] shadow-2xl dark:border-slate-700/80 dark:bg-[#111827]"
      >
        <div className="h-1 w-full bg-gradient-to-r from-[#10B981] via-[#0EA5E9] to-[#4F46E5]" />

        <div className="flex items-start justify-between gap-4 border-b border-[#C3D2EC] px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-emerald-50 p-2 text-[#10B981] dark:bg-emerald-950/60 dark:text-[#34D399]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {lang === 'am'
                  ? 'የስርዓት ደህንነት እና የመዳረሻ ቁጥጥር'
                  : 'Verified Security & Access Safeguards'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {authStatus.authenticated
                  ? 'Coordinator session active (in-memory Bearer token)'
                  : authStatus.bootstrapRequired
                    ? 'First-run Coordinator claim available'
                    : 'Read-only viewer mode active'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close security panel"
            className="rounded-xl p-1.5 text-slate-500 hover:bg-[#E2EAF9] hover:text-slate-800 cursor-pointer dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {/* Coordinator Session Banner */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] p-4 dark:border-slate-800 dark:bg-[#090D16]">
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                {authStatus.authenticated
                  ? 'Coordinator Controls Unlocked'
                  : authStatus.bootstrapRequired
                    ? 'Claim Coordinator Passcode'
                    : 'Coordinator Controls Locked'}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {authStatus.authenticated
                  ? 'You can run the solver, edit grids, approve requests, and import CSV data.'
                  : 'Public timetable viewing & student lookup stay open; admin edits require passcode verification.'}
              </p>
            </div>

            {authStatus.authenticated ? (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8C7E8] bg-[#EFF4FD] px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-[#D7E2F7] cursor-pointer dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Lock className="h-3.5 w-3.5" />
                Lock Session
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuthModal();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95 cursor-pointer dark:from-[#6366F1] dark:to-[#0EA5E9]"
              >
                <Unlock className="h-3.5 w-3.5" />
                {authStatus.bootstrapRequired ? 'Claim Passcode' : 'Unlock Coordinator'}
              </button>
            )}
          </div>

          {/* Active Safeguard Checklist */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {safeguards.map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-[#C3D2EC] bg-[#E2EAF9]/70 p-3 dark:border-slate-800 dark:bg-[#090D16]/75"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">
                    {item.label}
                  </span>
                  <CheckCircle2
                    className={`h-4 w-4 shrink-0 ${
                      item.ok ? 'text-[#10B981]' : 'text-amber-500'
                    }`}
                  />
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>

          {/* Recent Server Security Audit Trail */}
          <div>
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              {lang === 'am' ? 'የቅርብ ጊዜ የደህንነት መዝገብ' : 'Recent Server Audit Activity'}
            </p>
            <div className="mt-2 max-h-48 divide-y divide-[#C3D2EC]/70 overflow-y-auto rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] dark:divide-slate-800 dark:border-slate-800 dark:bg-[#090D16]">
              {loading && (
                <p className="p-3 text-xs text-slate-500">Loading security audit trail...</p>
              )}
              {!loading && !authStatus.authenticated && (summary?.auditEvents ?? []).length === 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs text-slate-600 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-[#4F46E5] dark:text-[#38BDF8]" />
                    {lang === 'am'
                      ? 'የአገልጋይ ኦዲት መዝገብን ለማየት የአስተባባሪ መዳረሻን ይክፈቱ።'
                      : 'Unlock Coordinator access to inspect server audit logs.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAuthModal();
                    }}
                    className="font-semibold text-[#4F46E5] hover:underline cursor-pointer dark:text-[#38BDF8]"
                  >
                    {authStatus.bootstrapRequired ? 'Claim Passcode' : 'Unlock'}
                  </button>
                </div>
              )}
              {!loading &&
                (summary?.auditEvents ?? []).map((ev) => (
                  <div
                    key={ev.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-[11px] font-bold text-[#4F46E5] dark:text-[#38BDF8]">
                        {ev.action}
                      </span>{' '}
                      <span className="text-slate-600 dark:text-slate-300">{ev.summary}</span>
                    </div>
                    <span className="font-mono text-[10px] text-slate-400 tabular-nums shrink-0">
                      {new Date(ev.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
