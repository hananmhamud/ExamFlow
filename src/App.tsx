import { useCallback, useEffect, useRef, useState } from 'react';
import { GraduationCap, Lock, Moon, ShieldCheck, Sun, UserCheck } from 'lucide-react';
import { BenchmarksView } from './components/BenchmarksView';
import { ConflictGraphView } from './components/ConflictGraphView';
import { CoordinatorAuthModal, type AuthStatusState } from './components/CoordinatorAuthModal';
import type { CsvImportType } from './components/CsvImportModal';
import { HeroOverview } from './components/HeroOverview';
import { Navbar } from './components/Navbar';
import { QuickGuideModal } from './components/QuickGuideModal';
import { SecuritySafeguardsModal } from './components/SecuritySafeguardsModal';
import {
  StudentPortalView,
  type NewPreferencePayload,
  type PortalLookupMode,
} from './components/StudentPortalView';
import { ToastContainer, type ToastItem, type ToastKind } from './components/ToastContainer';
import { WorkspaceView } from './components/WorkspaceView';
import type {
  ConflictViolation,
  Course,
  Enrollment,
  ExamPreferenceView,
  Invigilator,
  InvigilatorWorkload,
  Language,
  OutageRepairReport,
  PortalSection,
  PreferenceStatus,
  Room,
  ScheduledExam,
  SolverMetrics,
  Student,
  TimeSlot,
  WellnessConfig,
} from './types/examflow';
import { UI_TEXT } from './utils/i18n';

interface StatePayload {
  courses: Course[];
  rooms: Room[];
  timeslots: TimeSlot[];
  students: Student[];
  enrollments: Enrollment[];
  invigilators: Invigilator[];
  invigilatorWorkloads: InvigilatorWorkload[];
  schedule: ScheduledExam[];
  preferences: ExamPreferenceView[];
  wellnessConfig: WellnessConfig;
  lastSolverMetrics: SolverMetrics | null;
  violations: ConflictViolation[];
  roomUtilizationPct: number;
}

type DemoRole = 'admin' | 'instructor' | 'student';

export default function App() {
  const [activeSection, setActiveSection] = useState<PortalSection>('overview');
  const [portalStudentQuery, setPortalStudentQuery] = useState('STU-2026-001');
  const [portalLookupMode, setPortalLookupMode] = useState<PortalLookupMode>('student');
  const [demoRole, setDemoRole] = useState<DemoRole>('admin');
  const [quickGuideOpen, setQuickGuideOpen] = useState(false);

  // In-memory Coordinator Bearer token (never persisted to localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusState>({
    authConfigured: false,
    bootstrapRequired: true,
    authenticated: false,
    role: 'viewer',
    expiresAt: null,
  });
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('examflow-theme');
      if (saved === 'dark' || saved === 'light') return saved;
    }
    return 'light';
  });
  const [lang, setLang] = useState<Language>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('examflow-lang');
      if (saved === 'en' || saved === 'am') return saved;
    }
    return 'en';
  });

  const [state, setState] = useState<StatePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSolving, setIsSolving] = useState(false);
  const [isRepairing, setIsRepairing] = useState(false);
  const [lastRepairReport, setLastRepairReport] = useState<OutageRepairReport | null>(null);

  const [undoStack, setUndoStack] = useState<ScheduledExam[][]>([]);
  const [redoStack, setRedoStack] = useState<ScheduledExam[][]>([]);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastCounter = useRef(1);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    (kind: ToastKind, title: string, description?: string) => {
      const id = toastCounter.current++;
      setToasts((prev) => [...prev.slice(-3), { id, kind, title, description }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4200);
    },
    [],
  );

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    window.localStorage.setItem('examflow-theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
    window.localStorage.setItem('examflow-lang', lang);
  }, [lang]);

  const fetchState = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch('/api/state');
      if (!res.ok) throw new Error('Unable to load scheduling data');
      const data = (await res.json()) as StatePayload;
      setState(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect to ExamFlow API');
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshAuthStatus = useCallback(
    async (tokenOverride?: string | null) => {
      const tokenToUse = tokenOverride !== undefined ? tokenOverride : authToken;
      try {
        const res = await fetch('/api/auth/status', {
          headers: tokenToUse ? { Authorization: `Bearer ${tokenToUse}` } : undefined,
        });
        if (!res.ok) return;
        const data = (await res.json()) as AuthStatusState;
        setAuthStatus(data);
        if (!data.authenticated && tokenToUse) {
          setAuthToken(null);
        }
      } catch {
        // Ignore transient status poll error
      }
    },
    [authToken],
  );

  useEffect(() => {
    fetchState();
    refreshAuthStatus(null);
  }, [fetchState, refreshAuthStatus]);

  const coordinatorFetch = useCallback(
    async (url: string, options: RequestInit = {}): Promise<Response> => {
      const headers = new Headers(options.headers);
      if (authToken) {
        headers.set('Authorization', `Bearer ${authToken}`);
      }
      const res = await fetch(url, { ...options, headers });
      if (res.status === 401) {
        setAuthToken(null);
        await refreshAuthStatus(null);
        setAuthModalOpen(true);
        notify(
          'warning',
          lang === 'am' ? 'የአስተባባሪ ማረጋገጫ ያስፈልጋል' : 'Coordinator unlock required',
          lang === 'am'
            ? 'ለውጦችን ለማስቀመጥ የአስተባባሪ የይለፍ ቃል ያስገቡ።'
            : 'Verify or claim your Coordinator passcode to apply changes.',
        );
      }
      return res;
    },
    [authToken, lang, notify, refreshAuthStatus],
  );

  const handleSetupPasscode = async (passcode: string) => {
    const res = await fetch('/api/auth/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode }),
    });
    const data = (await res.json()) as {
      token?: string;
      expiresAt?: string;
      error?: string;
    };
    if (!res.ok || !data.token) {
      await refreshAuthStatus(null);
      throw new Error(data.error || 'Failed to configure Coordinator passcode.');
    }
    setAuthToken(data.token);
    setAuthStatus({
      authConfigured: true,
      bootstrapRequired: false,
      authenticated: true,
      role: 'coordinator',
      expiresAt: data.expiresAt ?? null,
    });
    notify(
      'success',
      lang === 'am' ? 'የአስተባባሪ መዳረሻ ተከፍቷል' : 'Coordinator access claimed',
      'Credentials hashed with scrypt in MySQL. Session token stored in memory only.',
    );
  };

  const handleLoginPasscode = async (passcode: string) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode }),
    });
    const data = (await res.json()) as {
      token?: string;
      expiresAt?: string;
      error?: string;
      bootstrapRequired?: boolean;
    };
    if (!res.ok || !data.token) {
      if (data.bootstrapRequired) {
        await refreshAuthStatus(null);
      }
      throw new Error(data.error || 'Invalid Coordinator passcode.');
    }
    setAuthToken(data.token);
    setAuthStatus({
      authConfigured: true,
      bootstrapRequired: false,
      authenticated: true,
      role: 'coordinator',
      expiresAt: data.expiresAt ?? null,
    });
    notify(
      'success',
      lang === 'am' ? 'የአስተባባሪ ክፍለ ጊዜ ተከፍቷል' : 'Coordinator workspace unlocked',
      'Verified Bearer session active in memory.',
    );
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
      });
    } catch {
      // Clear local session regardless
    }
    setAuthToken(null);
    await refreshAuthStatus(null);
    notify(
      'info',
      lang === 'am' ? 'የአስተባባሪ ክፍለ ጊዜ ተቆልፏል' : 'Coordinator session locked',
      'Switched back to read-only viewer mode.',
    );
  };

  const handleSolve = async (ignorePinned = false) => {
    if (!state) return;
    setIsSolving(true);
    setError(null);
    try {
      const res = await coordinatorFetch('/api/schedule/solve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ignorePinned }),
      });
      if (res.status === 401) return;
      if (!res.ok) throw new Error('Solver execution failed');
      setUndoStack((prev) => [...prev.slice(-19), state.schedule]);
      setRedoStack([]);
      const data = (await res.json()) as {
        schedule: ScheduledExam[];
        metrics: SolverMetrics;
        violations: ConflictViolation[];
        roomUtilizationPct: number;
        preferences?: ExamPreferenceView[];
        invigilatorWorkloads?: InvigilatorWorkload[];
        wellnessConfig?: WellnessConfig;
      };
      setLastRepairReport(null);
      setState((prev) =>
        prev
          ? {
              ...prev,
              schedule: data.schedule,
              lastSolverMetrics: data.metrics,
              violations: data.violations,
              roomUtilizationPct: data.roomUtilizationPct,
              preferences: data.preferences ?? prev.preferences,
              invigilatorWorkloads: data.invigilatorWorkloads ?? prev.invigilatorWorkloads,
              wellnessConfig: data.wellnessConfig ?? prev.wellnessConfig,
            }
          : prev,
      );
      if (data.violations.length === 0) {
        notify(
          'success',
          lang === 'am' ? 'የፈተና መርሐግብር በተሳካ ሁኔታ ተፈቷል' : 'Timetable solved cleanly',
          `${data.schedule.length} courses scheduled in ${data.metrics.solveTimeMs.toFixed(2)} ms · 0 conflicts.`,
        );
      } else {
        notify(
          'warning',
          lang === 'am' ? 'መርሐግብሩ ተሰርቷል ነገር ግን ማስተካከያ ያስፈልጋል' : 'Schedule solved with warnings',
          `${data.violations.length} constraint check(s) require attention.`,
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to solve schedule';
      setError(msg);
      notify('error', lang === 'am' ? 'ስሌቱ አልተሳካም' : 'Solver failed', msg);
    } finally {
      setIsSolving(false);
    }
  };

  const handleUpdateSchedule = async (nextSchedule: ScheduledExam[], recordHistory = true) => {
    if (!state) return;
    const res = await coordinatorFetch('/api/schedule', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ schedule: nextSchedule }),
    });
    if (res.status === 401) return;
    if (!res.ok) {
      setError('Failed to save schedule changes');
      notify('error', 'Save failed', 'Could not persist schedule change to MySQL.');
      return;
    }
    if (recordHistory) {
      setUndoStack((prev) => [...prev.slice(-19), state.schedule]);
      setRedoStack([]);
    }
    const data = (await res.json()) as {
      schedule: ScheduledExam[];
      metrics: SolverMetrics;
      violations: ConflictViolation[];
      roomUtilizationPct: number;
      preferences?: ExamPreferenceView[];
      invigilatorWorkloads?: InvigilatorWorkload[];
    };
    setState((prev) =>
      prev
        ? {
            ...prev,
            schedule: data.schedule,
            lastSolverMetrics: data.metrics,
            violations: data.violations,
            roomUtilizationPct: data.roomUtilizationPct,
            preferences: data.preferences ?? prev.preferences,
            invigilatorWorkloads: data.invigilatorWorkloads ?? prev.invigilatorWorkloads,
          }
        : prev,
    );
    if (recordHistory) {
      notify(
        data.violations.length === 0 ? 'success' : 'warning',
        lang === 'am' ? 'መርሐግብር ተዘምኗል' : 'Schedule updated',
        data.violations.length === 0
          ? 'Saved to TiDB / MySQL database with 0 conflicts.'
          : `${data.violations.length} conflict alert(s) detected.`,
      );
    }
  };

  const handleUpdateWellnessConfig = async (config: WellnessConfig) => {
    if (!state) return;
    const res = await coordinatorFetch('/api/wellness', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    });
    if (res.status === 401) return;
    if (!res.ok) {
      setError('Failed to update wellness settings');
      notify('error', 'Wellness update failed');
      return;
    }
    const data = (await res.json()) as {
      wellnessConfig: WellnessConfig;
      wellness: {
        backToBackStudentCount: number;
        overDailyLimitStudentCount: number;
        studentFatigueScore: number;
      };
    };
    setState((prev) =>
      prev
        ? {
            ...prev,
            wellnessConfig: data.wellnessConfig,
            lastSolverMetrics: prev.lastSolverMetrics
              ? { ...prev.lastSolverMetrics, ...data.wellness }
              : prev.lastSolverMetrics,
          }
        : prev,
    );
    notify(
      'info',
      lang === 'am' ? 'የተማሪ እረፍት ህግ ተዘምኗል' : 'Student wellness rule saved',
      `Max ${config.maxExamsPerDay}/day · ${config.avoidBackToBack ? 'Avoiding back-to-back exams' : 'Back-to-back allowed'}.`,
    );
  };

  const handleEmergencyRepair = async (payload: {
    unavailableRoomIds: string[];
    unavailableBuildings?: string[];
    unavailableTimeslotIds: string[];
    outageReason: string;
  }) => {
    if (!state) return;
    setIsRepairing(true);
    setError(null);
    try {
      const res = await coordinatorFetch('/api/schedule/repair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) return;
      if (!res.ok) throw new Error('Emergency schedule repair failed');
      setUndoStack((prev) => [...prev.slice(-19), state.schedule]);
      setRedoStack([]);
      const data = (await res.json()) as {
        schedule: ScheduledExam[];
        metrics: SolverMetrics;
        violations: ConflictViolation[];
        roomUtilizationPct: number;
        preferences?: ExamPreferenceView[];
        invigilatorWorkloads?: InvigilatorWorkload[];
        report: OutageRepairReport;
      };
      setLastRepairReport(data.report);
      setState((prev) =>
        prev
          ? {
              ...prev,
              schedule: data.schedule,
              lastSolverMetrics: data.metrics,
              violations: data.violations,
              roomUtilizationPct: data.roomUtilizationPct,
              preferences: data.preferences ?? prev.preferences,
              invigilatorWorkloads: data.invigilatorWorkloads ?? prev.invigilatorWorkloads,
            }
          : prev,
      );
      notify(
        data.report.solved ? 'success' : 'warning',
        lang === 'am' ? 'የአደጋ ጊዜ ጥገና ተጠናቋል' : 'Outage repair complete',
        `${data.report.repairedDeltas.length} relocated · ${data.report.untouchedCount} unaffected exams locked.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Emergency outage repair failed';
      setError(msg);
      notify('error', 'Emergency repair failed', msg);
    } finally {
      setIsRepairing(false);
    }
  };

  const handleUndo = async () => {
    if (!state || undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, state.schedule]);
    await handleUpdateSchedule(previous, false);
    notify('info', lang === 'am' ? 'ቀዳሚው ለውጥ ተመልሷል' : 'Reverted last schedule change');
  };

  const handleRedo = async () => {
    if (!state || redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, state.schedule]);
    await handleUpdateSchedule(next, false);
    notify('info', lang === 'am' ? 'ለውጡ እንደገና ተተግብሯል' : 'Restored schedule change');
  };

  const handleResetSeed = async () => {
    const res = await coordinatorFetch('/api/reset', { method: 'POST' });
    if (res.status === 401) return;
    if (res.ok) {
      setUndoStack([]);
      setRedoStack([]);
      setLastRepairReport(null);
      const data = (await res.json()) as StatePayload;
      setState(data);
      notify(
        'info',
        lang === 'am' ? 'የመጀመሪያ ውሂብ ዳግም ተጀምሯል' : 'University dataset reset',
        `${data.courses.length} courses and ${data.students.length} students restored.`,
      );
    } else {
      notify('error', 'Reset failed', 'Could not reset seed dataset.');
    }
  };

  const handleSaveCourse = async (course: Partial<Course>) => {
    const res = await coordinatorFetch('/api/courses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(course),
    });
    if (res.status === 401) return;
    if (res.ok) {
      await fetchState();
      notify('success', 'Course saved', course.code ? `${course.code} persisted to MySQL.` : undefined);
    } else {
      notify('error', 'Could not save course');
    }
  };

  const handleDeleteCourse = async (id: string) => {
    const res = await coordinatorFetch(`/api/courses/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.status === 401) return;
    if (res.ok) {
      await fetchState();
      notify('info', 'Course removed');
    } else {
      notify('error', 'Could not remove course');
    }
  };

  const handleSaveRoom = async (room: Partial<Room>) => {
    const res = await coordinatorFetch('/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(room),
    });
    if (res.status === 401) return;
    if (res.ok) {
      await fetchState();
      notify('success', 'Room saved', room.name);
    } else {
      notify('error', 'Could not save room');
    }
  };

  const handleDeleteRoom = async (id: string) => {
    const res = await coordinatorFetch(`/api/rooms/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.status === 401) return;
    if (res.ok) {
      await fetchState();
      notify('info', 'Room removed');
    } else {
      notify('error', 'Could not remove room');
    }
  };

  const handleSaveInvigilator = async (inv: Partial<Invigilator>) => {
    const res = await coordinatorFetch('/api/invigilators', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(inv),
    });
    if (res.status === 401) return;
    if (res.ok) {
      await fetchState();
      notify('success', 'Proctor saved', inv.fullName);
    } else {
      notify('error', 'Could not save proctor');
    }
  };

  const handleDeleteInvigilator = async (id: string) => {
    const res = await coordinatorFetch(`/api/invigilators/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.status === 401) return;
    if (res.ok) {
      await fetchState();
      notify('info', 'Proctor removed');
    } else {
      notify('error', 'Could not remove proctor');
    }
  };

  const handleSaveTimeslot = async (slot: Partial<TimeSlot>) => {
    const res = await coordinatorFetch('/api/timeslots', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(slot),
    });
    if (res.status === 401) return;
    if (res.ok) {
      await fetchState();
      notify('success', 'Time slot saved');
    } else {
      notify('error', 'Could not save time slot');
    }
  };

  const handleDeleteTimeslot = async (id: string) => {
    const res = await coordinatorFetch(`/api/timeslots/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.status === 401) return;
    if (res.ok) {
      await fetchState();
      notify('info', 'Time slot removed');
    } else {
      notify('error', 'Could not remove time slot');
    }
  };

  const handleAddEnrollment = async (
    studentNumber: string,
    studentName: string,
    courseId: string,
  ) => {
    const res = await coordinatorFetch('/api/enrollments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentNumber, studentName, courseId }),
    });
    if (res.status === 401) return;
    if (res.ok) {
      await fetchState();
      notify('success', 'Student enrolled', studentNumber);
    } else {
      notify('error', 'Could not add enrollment');
    }
  };

  const handleRemoveEnrollment = async (studentId: string, courseId: string) => {
    const res = await coordinatorFetch('/api/enrollments', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId, courseId }),
    });
    if (res.status === 401) return;
    if (res.ok) {
      await fetchState();
      notify('info', 'Enrollment removed');
    } else {
      notify('error', 'Could not remove enrollment');
    }
  };

  const handleBulkImport = async (
    type: CsvImportType,
    rows: Record<string, string>[],
  ): Promise<number> => {
    const res = await coordinatorFetch('/api/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, rows }),
    });
    if (res.status === 401) {
      throw new Error('Coordinator authentication required for CSV import');
    }
    if (!res.ok) {
      notify('error', 'CSV import failed');
      throw new Error('CSV import failed on server');
    }
    const data = (await res.json()) as { imported: number };
    await fetchState();
    notify('success', 'Bulk CSV imported', `${data.imported} ${type} records upserted.`);
    return data.imported;
  };

  const handleSubmitPreference = async (
    payload: NewPreferencePayload,
  ): Promise<{
    preference: ExamPreferenceView;
    preCheck: { compatible: boolean; hints: string[] };
  }> => {
    const res = await fetch('/api/preferences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      preference?: ExamPreferenceView;
      preCheck?: { compatible: boolean; hints: string[] };
      error?: string;
    };
    if (!res.ok || !data.preference || !data.preCheck) {
      notify('error', 'Submission failed', data.error || 'Unable to save exam preference.');
      throw new Error(data.error || 'Failed to submit exam preference');
    }
    const prefRes = await fetch('/api/preferences');
    if (prefRes.ok) {
      const prefData = (await prefRes.json()) as { preferences: ExamPreferenceView[] };
      setState((prev) => (prev ? { ...prev, preferences: prefData.preferences } : prev));
    }
    notify(
      data.preCheck.compatible ? 'success' : 'warning',
      lang === 'am' ? 'የምርጫ ጥያቄ ቀርቧል' : 'Preference request submitted',
      data.preCheck.compatible
        ? `Request #${data.preference.id} queued with zero conflicts.`
        : `Request #${data.preference.id} queued with compatibility notes.`,
    );
    return { preference: data.preference, preCheck: data.preCheck };
  };

  const handleUpdatePreferenceStatus = async (id: number, status: PreferenceStatus) => {
    const res = await coordinatorFetch(`/api/preferences/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.status === 401) return;
    if (!res.ok) {
      setError('Failed to update preference status');
      notify('error', 'Status update failed');
      return;
    }
    const prefRes = await fetch('/api/preferences');
    if (prefRes.ok) {
      const prefData = (await prefRes.json()) as { preferences: ExamPreferenceView[] };
      setState((prev) => (prev ? { ...prev, preferences: prefData.preferences } : prev));
    }
    notify(
      status === 'APPROVED' ? 'success' : 'info',
      status === 'APPROVED'
        ? lang === 'am'
          ? 'ጥያቄው ጸድቋል'
          : 'Preference request approved'
        : lang === 'am'
          ? 'ጥያቄው ውድቅ ተደርጓል'
          : 'Preference request rejected',
      status === 'APPROVED' ? 'Re-run the solver to prioritize this preference.' : undefined,
    );
  };

  const handleSwitchDemoRole = (role: DemoRole) => {
    setDemoRole(role);
    if (role === 'admin') {
      setActiveSection('workspace');
      notify(
        'info',
        lang === 'am' ? 'የአስተባባሪ እይታ ተከፍቷል' : 'Switched to Admin Coordinator View',
        authStatus.authenticated
          ? 'Coordinator session active — full scheduler and repair controls unlocked.'
          : 'Viewing Coordinator Workspace. Unlock or claim passcode to apply edits.',
      );
    } else if (role === 'instructor') {
      setPortalLookupMode('instructor');
      setActiveSection('portal');
      notify(
        'info',
        lang === 'am' ? 'የመምህር እይታ ተከፍቷል' : 'Switched to Instructor View',
        'Showing faculty exam schedule and slot preference requests.',
      );
    } else {
      setPortalLookupMode('student');
      setPortalStudentQuery('STU-2026-001');
      setActiveSection('portal');
      notify(
        'info',
        lang === 'am' ? 'የተማሪ እይታ (STU001) ተከፍቷል' : 'Switched to Student View (STU001)',
        'Loaded personal Ethiopian Local Time slip & seat code for STU-2026-001.',
      );
    }
  };

  const t = UI_TEXT[lang];

  return (
    <div className="min-h-screen overflow-x-clip bg-[#DAE4F5] text-slate-900 transition-colors dark:bg-[#090D16] dark:text-slate-100">
      <div className="no-print sticky top-0 z-40 shadow-sm">
        <Navbar
          activeSection={activeSection}
          lang={lang}
          onToggleLang={setLang}
          onNavigate={setActiveSection}
          onOpenQuickGuide={() => setQuickGuideOpen(true)}
        />

        {/* Sub-Header Utility Strip: Demo View Mode Switcher, Security & Theme Toggle */}
        <div className="border-b border-[#B8C7E8] bg-[#E5ECFA]/95 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0D1426]/92">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-3 py-2 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center gap-3">
              <div className="text-xs text-slate-600 dark:text-slate-400">
                {t.subHeaderLead} ·{' '}
                <span className="font-semibold text-slate-900 dark:text-slate-200">
                  {activeSection === 'overview'
                    ? t.navOverview
                    : activeSection === 'workspace'
                      ? t.navWorkspace
                      : activeSection === 'graph'
                        ? t.navGraph
                        : activeSection === 'benchmarks'
                          ? t.navBenchmarks
                          : t.navPortal}
                </span>
              </div>
            </div>

            <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
              {/* 1-Click Demo View Mode Switcher */}
              <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-[#C3D2EC] bg-[#D7E2F7] p-0.5 dark:border-slate-700/80 dark:bg-[#111827]/90">
                <span className="hidden sm:inline-block px-2 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  {t.demoModeLabel}:
                </span>
                <button
                  type="button"
                  onClick={() => handleSwitchDemoRole('admin')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap cursor-pointer transition-all duration-150 ${
                    demoRole === 'admin' && activeSection === 'workspace'
                      ? 'bg-[#4F46E5] text-white shadow-xs dark:bg-[#1E293B] dark:text-[#38BDF8]'
                      : 'text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {t.demoAdmin}
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchDemoRole('instructor')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap cursor-pointer transition-all duration-150 ${
                    demoRole === 'instructor' && activeSection === 'portal'
                      ? 'bg-[#4F46E5] text-white shadow-xs dark:bg-[#1E293B] dark:text-[#38BDF8]'
                      : 'text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  {t.demoInstructor}
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchDemoRole('student')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap cursor-pointer transition-all duration-150 ${
                    demoRole === 'student' && activeSection === 'portal'
                      ? 'bg-[#4F46E5] text-white shadow-xs dark:bg-[#1E293B] dark:text-[#38BDF8]'
                      : 'text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <GraduationCap className="h-3.5 w-3.5" />
                  {t.demoStudent}
                </button>
              </div>

              {/* Theme Switcher */}
              <div className="flex items-center gap-1 rounded-xl border border-[#C3D2EC] bg-[#D7E2F7] p-0.5 dark:border-slate-700/80 dark:bg-[#111827]/90">
                <button
                  type="button"
                  onClick={() => setTheme('light')}
                  aria-label="Switch to Light Mode"
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer transition-all duration-150 ${
                    theme === 'light'
                      ? 'bg-[#EEF3FE] text-[#1E1B4B] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5" />
                  Light
                </button>
                <button
                  type="button"
                  onClick={() => setTheme('dark')}
                  aria-label="Switch to Dark Mode"
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer transition-all duration-150 ${
                    theme === 'dark'
                      ? 'bg-[#1E293B] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5" />
                  Dark
                </button>
              </div>

              {/* Security & Coordinator Access Pill */}
              <button
                type="button"
                onClick={() => setSecurityModalOpen(true)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  authStatus.authenticated
                    ? 'border-emerald-300 bg-emerald-100/80 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-[#C3D2EC] bg-[#EFF4FD] text-slate-800 hover:bg-[#E2EAF9] dark:border-slate-700/80 dark:bg-[#111827]/90 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                {authStatus.authenticated ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-[#10B981]" />
                ) : (
                  <Lock className="h-3.5 w-3.5 text-[#4F46E5] dark:text-[#38BDF8]" />
                )}
                <span className="hidden sm:inline">
                  {authStatus.authenticated
                    ? lang === 'am'
                      ? 'ደህንነቱ የተጠበቀ'
                      : 'Unlocked'
                    : lang === 'am'
                      ? 'ደህንነት'
                      : 'Security'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="mx-auto mt-4 max-w-[1440px] px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            <span>{error}</span>
            <button
              type="button"
              onClick={fetchState}
              className="font-semibold underline cursor-pointer"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {loading && (
        <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-10 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="h-72 animate-pulse rounded-2xl border border-[#C3D2EC] bg-[#EEF3FC] lg:col-span-7 dark:border-slate-800/80 dark:bg-[#111827]/80" />
            <div className="h-72 animate-pulse rounded-2xl border border-[#C3D2EC] bg-[#EEF3FC] lg:col-span-5 dark:border-slate-800/80 dark:bg-[#111827]/80" />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-28 animate-pulse rounded-2xl border border-[#C3D2EC] bg-[#EEF3FC] dark:border-slate-800/80 dark:bg-[#111827]/80"
              />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="h-48 animate-pulse rounded-2xl border border-[#C3D2EC] bg-[#EEF3FC] lg:col-span-7 dark:border-slate-800/80 dark:bg-[#111827]/80" />
            <div className="h-48 animate-pulse rounded-2xl border border-[#C3D2EC] bg-[#EEF3FC] lg:col-span-5 dark:border-slate-800/80 dark:bg-[#111827]/80" />
          </div>
        </div>
      )}

      {!loading && state && (
        <main className="pb-12">
          {activeSection === 'overview' && (
            <HeroOverview
              courses={state.courses}
              rooms={state.rooms}
              timeslots={state.timeslots}
              students={state.students}
              invigilators={state.invigilators}
              schedule={state.schedule}
              metrics={state.lastSolverMetrics}
              violations={state.violations}
              roomUtilizationPct={state.roomUtilizationPct}
              theme={theme}
              lang={lang}
              isSolving={isSolving}
              onRunSolver={() => handleSolve(false)}
              onNavigate={setActiveSection}
              onQuickStudentLookup={(q) => {
                setPortalLookupMode('student');
                setPortalStudentQuery(q.trim() || 'STU-2026-001');
                setDemoRole('student');
                setActiveSection('portal');
              }}
            />
          )}

          {activeSection === 'workspace' && (
            <WorkspaceView
              courses={state.courses}
              rooms={state.rooms}
              timeslots={state.timeslots}
              students={state.students}
              enrollments={state.enrollments}
              invigilators={state.invigilators}
              invigilatorWorkloads={state.invigilatorWorkloads}
              schedule={state.schedule}
              preferences={state.preferences}
              wellnessConfig={state.wellnessConfig}
              lastRepairReport={lastRepairReport}
              metrics={state.lastSolverMetrics}
              violations={state.violations}
              roomUtilizationPct={state.roomUtilizationPct}
              lang={lang}
              isSolving={isSolving}
              isRepairing={isRepairing}
              canUndo={undoStack.length > 0}
              canRedo={redoStack.length > 0}
              undoCount={undoStack.length}
              redoCount={redoStack.length}
              onSolve={handleSolve}
              onUpdateSchedule={handleUpdateSchedule}
              onUpdateWellnessConfig={handleUpdateWellnessConfig}
              onEmergencyRepair={handleEmergencyRepair}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onResetSeed={handleResetSeed}
              onUpdatePreferenceStatus={handleUpdatePreferenceStatus}
              onSaveCourse={handleSaveCourse}
              onDeleteCourse={handleDeleteCourse}
              onSaveRoom={handleSaveRoom}
              onDeleteRoom={handleDeleteRoom}
              onSaveInvigilator={handleSaveInvigilator}
              onDeleteInvigilator={handleDeleteInvigilator}
              onSaveTimeslot={handleSaveTimeslot}
              onDeleteTimeslot={handleDeleteTimeslot}
              onAddEnrollment={handleAddEnrollment}
              onRemoveEnrollment={handleRemoveEnrollment}
              onBulkImport={handleBulkImport}
              onNotify={notify}
              isCoordinatorUnlocked={authStatus.authenticated}
              bootstrapRequired={authStatus.bootstrapRequired}
              onOpenAuthModal={() => setAuthModalOpen(true)}
              onOpenSecurityModal={() => setSecurityModalOpen(true)}
            />
          )}

          {activeSection === 'graph' && (
            <ConflictGraphView
              schedule={state.schedule}
              rooms={state.rooms}
              timeslots={state.timeslots}
              lang={lang}
            />
          )}

          {activeSection === 'benchmarks' && (
            <BenchmarksView
              courses={state.courses}
              rooms={state.rooms}
              schedule={state.schedule}
              lang={lang}
              onOpenConflictGraph={() => setActiveSection('graph')}
            />
          )}

          {activeSection === 'portal' && (
            <StudentPortalView
              courses={state.courses}
              rooms={state.rooms}
              timeslots={state.timeslots}
              students={state.students}
              enrollments={state.enrollments}
              invigilators={state.invigilators}
              schedule={state.schedule}
              preferences={state.preferences}
              lang={lang}
              initialStudentQuery={portalStudentQuery}
              initialLookupMode={portalLookupMode}
              onNotify={notify}
              onSubmitPreference={handleSubmitPreference}
            />
          )}
        </main>
      )}

      <QuickGuideModal
        open={quickGuideOpen}
        lang={lang}
        onClose={() => setQuickGuideOpen(false)}
        onNavigate={setActiveSection}
      />

      <CoordinatorAuthModal
        open={authModalOpen}
        authStatus={authStatus}
        lang={lang}
        onClose={() => setAuthModalOpen(false)}
        onSetupPasscode={handleSetupPasscode}
        onLoginPasscode={handleLoginPasscode}
      />

      <SecuritySafeguardsModal
        open={securityModalOpen}
        lang={lang}
        authStatus={authStatus}
        authToken={authToken}
        onClose={() => setSecurityModalOpen(false)}
        onOpenAuthModal={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
