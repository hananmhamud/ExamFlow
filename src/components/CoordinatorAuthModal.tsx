import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, KeyRound, Lock, ShieldCheck, X } from 'lucide-react';
import type { Language } from '../types/examflow';

export interface AuthStatusState {
  authConfigured: boolean;
  bootstrapRequired: boolean;
  authenticated: boolean;
  role: 'coordinator' | 'viewer';
  expiresAt: string | null;
}

interface CoordinatorAuthModalProps {
  open: boolean;
  authStatus: AuthStatusState;
  lang: Language;
  onClose: () => void;
  onSetupPasscode: (passcode: string) => Promise<void>;
  onLoginPasscode: (passcode: string) => Promise<void>;
}

export function CoordinatorAuthModal({
  open,
  authStatus,
  lang,
  onClose,
  onSetupPasscode,
  onLoginPasscode,
}: CoordinatorAuthModalProps) {
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const isBootstrap = authStatus.bootstrapRequired;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (passcode.trim().length < 8) {
      setError(
        lang === 'am'
          ? 'የይለፍ ቃሉ ቢያንስ 8 ፊደላት ወይም ቁጥሮች መሆን አለበት።'
          : 'Passcode must be at least 8 characters.',
      );
      return;
    }
    if (isBootstrap && passcode !== confirmPasscode) {
      setError(
        lang === 'am'
          ? 'ሁለቱ የይለፍ ቃሎች አልተመሳሰሉም።'
          : 'Passcodes do not match.',
      );
      return;
    }

    setSubmitting(true);
    try {
      if (isBootstrap) {
        await onSetupPasscode(passcode.trim());
      } else {
        await onLoginPasscode(passcode.trim());
      }
      setPasscode('');
      setConfirmPasscode('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Coordinator Security Verification"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] shadow-2xl dark:border-slate-700/80 dark:bg-[#111827]"
      >
        <div className="h-1 w-full bg-gradient-to-r from-[#4F46E5] via-[#0EA5E9] to-[#10B981]" />

        <div className="flex items-start justify-between gap-3 border-b border-[#C3D2EC] px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl bg-indigo-50 p-2 text-[#4F46E5] dark:bg-indigo-950/70 dark:text-[#38BDF8]">
              {isBootstrap ? <KeyRound className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {isBootstrap
                  ? lang === 'am'
                    ? 'የአስተባባሪ የይለፍ ቃል ያዘጋጁ'
                    : 'Claim Coordinator Access'
                  : lang === 'am'
                    ? 'የአስተባባሪ መግቢያ ማረጋገጫ'
                    : 'Unlock Coordinator Workspace'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isBootstrap
                  ? lang === 'am'
                    ? 'የመጀመሪያ ጊዜ ማዋቀር · በTiDB / MySQL ላይ በደህንነት ይቀመጣል'
                    : 'First-run setup · Stored as a salted scrypt hash in TiDB / MySQL'
                  : lang === 'am'
                    ? 'ለውጦችን ለማስቀመጥ የአስተባባሪ የይለፍ ቃል ያስገቡ'
                    : 'Verify Coordinator passcode to edit or solve timetables'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close security modal"
            className="rounded-xl p-1.5 text-slate-500 hover:bg-[#E2EAF9] hover:text-slate-800 cursor-pointer dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="coord-passcode"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {isBootstrap
                ? lang === 'am'
                  ? 'አዲስ የአስተባባሪ የይለፍ ቃል (8+ ፊደላት)'
                  : 'Create Coordinator Passcode (8+ characters)'
                : lang === 'am'
                  ? 'የአስተባባሪ የይለፍ ቃል'
                  : 'Coordinator Passcode'}
            </label>
            <input
              id="coord-passcode"
              type="password"
              autoFocus
              required
              minLength={8}
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="••••••••••••"
              className="w-full rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#4F46E5] focus:outline-none dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
            />
          </div>

          {isBootstrap && (
            <div>
              <label
                htmlFor="coord-passcode-confirm"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {lang === 'am' ? 'የይለፍ ቃሉን ያረጋግጡ' : 'Confirm Passcode'}
              </label>
              <input
                id="coord-passcode-confirm"
                type="password"
                required
                minLength={8}
                value={confirmPasscode}
                onChange={(e) => setConfirmPasscode(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#4F46E5] focus:outline-none dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              />
            </div>
          )}

          <div className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] p-3 text-[11px] leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-[#090D16] dark:text-slate-400">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
              <ShieldCheck className="h-3.5 w-3.5 text-[#10B981]" />
              {lang === 'am' ? 'የተረጋገጠ የደህንነት ጥበቃ' : 'Active Server Safeguards'}
            </div>
            <p className="mt-1">
              {isBootstrap
                ? 'Session tokens stay strictly in memory (never written to browser storage). You can also set COORDINATOR_PASSCODE in Environment Secrets.'
                : 'Verified via server-side scrypt/HMAC Bearer token with sliding-window brute-force rate limiting.'}
            </p>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-xs font-medium text-slate-600 hover:bg-[#E2EAF9] cursor-pointer dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {lang === 'am' ? 'ይቅር' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#2563EB] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:opacity-95 disabled:opacity-60 cursor-pointer dark:from-[#6366F1] dark:to-[#0EA5E9]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {submitting
                ? 'Verifying...'
                : isBootstrap
                  ? 'Claim & Unlock'
                  : 'Unlock Coordinator'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
