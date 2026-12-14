import { useMemo, useState, type FormEvent } from 'react';
import {
  Accessibility,
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  HeartPulse,
  Inbox,
  Lock,
  Monitor,
  PenTool,
  Play,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Split,
  Trash2,
  Undo2,
  Unlock,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type {
  ConflictViolation,
  Course,
  Enrollment,
  ExamPreferenceView,
  Invigilator,
  InvigilatorWorkload,
  Language,
  OutageRepairReport,
  PreferenceStatus,
  RequiredRoomType,
  Room,
  RoomType,
  ScheduledExam,
  SolverMetrics,
  Student,
  TimeSlot,
  WellnessConfig,
} from '../types/examflow';
import {
  downloadScheduleCsv,
  downloadScheduleIcs,
  resolveScheduleRows,
} from '../utils/exports';
import {
  formatCompactEthiopianRange,
  formatEthiopianTime,
  formatSlotDisplay,
  translatePreferenceStatus,
  translateRoomType,
  UI_TEXT,
} from '../utils/i18n';
import { CsvImportModal, type CsvImportType } from './CsvImportModal';
import { EmergencyRepairModal } from './EmergencyRepairModal';
import type { ToastKind } from './ToastContainer';

type WorkspaceTab = 'timetable' | 'courses' | 'rooms' | 'timeslots' | 'enrollments' | 'proctors';
type GridMode = 'slots' | 'rooms';

function formatRoomTypeLabel(type: RoomType | RequiredRoomType): string {
  if (type === 'COMPUTER_LAB') return 'Computer Lab';
  if (type === 'DRAWING_STUDIO') return 'Drawing Studio';
  if (type === 'LECTURE_HALL') return 'Lecture Hall';
  return 'Any Standard Hall';
}

interface WorkspaceViewProps {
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
  lastRepairReport: OutageRepairReport | null;
  metrics: SolverMetrics | null;
  violations: ConflictViolation[];
  roomUtilizationPct: number;
  lang: Language;
  isSolving: boolean;
  isRepairing: boolean;
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  onSolve: (ignorePinned?: boolean) => Promise<void>;
  onUpdateSchedule: (nextSchedule: ScheduledExam[], recordHistory?: boolean) => Promise<void>;
  onUpdateWellnessConfig: (config: WellnessConfig) => Promise<void>;
  onEmergencyRepair: (payload: {
    unavailableRoomIds: string[];
    unavailableBuildings?: string[];
    unavailableTimeslotIds: string[];
    outageReason: string;
  }) => Promise<void>;
  onUndo: () => Promise<void>;
  onRedo: () => Promise<void>;
  onResetSeed: () => Promise<void>;
  onUpdatePreferenceStatus: (id: number, status: PreferenceStatus) => Promise<void>;
  onSaveCourse: (course: Partial<Course>) => Promise<void>;
  onDeleteCourse: (id: string) => Promise<void>;
  onSaveRoom: (room: Partial<Room>) => Promise<void>;
  onDeleteRoom: (id: string) => Promise<void>;
  onSaveInvigilator: (inv: Partial<Invigilator>) => Promise<void>;
  onDeleteInvigilator: (id: string) => Promise<void>;
  onSaveTimeslot: (slot: Partial<TimeSlot>) => Promise<void>;
  onDeleteTimeslot: (id: string) => Promise<void>;
  onAddEnrollment: (studentNumber: string, studentName: string, courseId: string) => Promise<void>;
  onRemoveEnrollment: (studentId: string, courseId: string) => Promise<void>;
  onBulkImport: (type: CsvImportType, rows: Record<string, string>[]) => Promise<number>;
  onNotify?: (kind: ToastKind, title: string, description?: string) => void;
  isCoordinatorUnlocked?: boolean;
  bootstrapRequired?: boolean;
  onOpenAuthModal?: () => void;
  onOpenSecurityModal?: () => void;
}

export function WorkspaceView({
  courses,
  rooms,
  timeslots,
  students,
  enrollments,
  invigilators,
  invigilatorWorkloads,
  schedule,
  preferences,
  wellnessConfig,
  lastRepairReport,
  metrics,
  violations,
  roomUtilizationPct,
  lang,
  isSolving,
  isRepairing,
  canUndo,
  canRedo,
  undoCount,
  redoCount,
  onSolve,
  onUpdateSchedule,
  onUpdateWellnessConfig,
  onEmergencyRepair,
  onUndo,
  onRedo,
  onResetSeed,
  onUpdatePreferenceStatus,
  onSaveCourse,
  onDeleteCourse,
  onSaveRoom,
  onDeleteRoom,
  onSaveInvigilator,
  onDeleteInvigilator,
  onSaveTimeslot,
  onDeleteTimeslot,
  onAddEnrollment,
  onRemoveEnrollment,
  onBulkImport,
  onNotify,
  isCoordinatorUnlocked = false,
  bootstrapRequired = false,
  onOpenAuthModal,
  onOpenSecurityModal,
}: WorkspaceViewProps) {
  const t = UI_TEXT[lang];
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('timetable');
  const [gridMode, setGridMode] = useState<GridMode>('slots');
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [dragCourseId, setDragCourseId] = useState<string | null>(null);
  const [dropTargetSlotId, setDropTargetSlotId] = useState<string | null>(null);
  const [showRequestsDrawer, setShowRequestsDrawer] = useState(false);
  const [showRepairModal, setShowRepairModal] = useState(false);
  const [showProctorSummary, setShowProctorSummary] = useState(true);
  const [dismissedRepairReport, setDismissedRepairReport] = useState<OutageRepairReport | null>(
    null,
  );
  const [requestsFilter, setRequestsFilter] = useState<'PENDING' | 'ALL'>('ALL');
  const [updatingPrefId, setUpdatingPrefId] = useState<number | null>(null);

  // Modals
  const [csvModal, setCsvModal] = useState<{ open: boolean; type: CsvImportType }>({
    open: false,
    type: 'courses',
  });
  const [editingExam, setEditingExam] = useState<ScheduledExam | null>(null);
  const [editSlotId, setEditSlotId] = useState('');
  const [editRoomId, setEditRoomId] = useState('');

  // CRUD Form States
  const [courseForm, setCourseForm] = useState<Partial<Course> | null>(null);
  const [roomForm, setRoomForm] = useState<Partial<Room> | null>(null);
  const [invForm, setInvForm] = useState<Partial<Invigilator> | null>(null);
  const [slotForm, setSlotForm] = useState<Partial<TimeSlot> | null>(null);
  const [enrollForm, setEnrollForm] = useState({
    studentNumber: '',
    studentName: '',
    courseId: courses[0]?.id || '',
  });

  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);
  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const slotMap = useMemo(() => new Map(timeslots.map((t) => [t.id, t])), [timeslots]);
  const invMap = useMemo(() => new Map(invigilators.map((i) => [i.id, i])), [invigilators]);
  const scheduleMap = useMemo(() => new Map(schedule.map((s) => [s.courseId, s])), [schedule]);

  const proctorStats = useMemo(() => {
    const active = invigilatorWorkloads.filter((w) => w.assignedShifts > 0);
    const counts = invigilatorWorkloads.map((w) => w.assignedShifts);
    const maxShift = counts.length > 0 ? Math.max(...counts) : 0;
    const minShift = counts.length > 0 ? Math.min(...counts) : 0;
    return {
      activeCount: active.length,
      totalCount: invigilators.length,
      minShift,
      maxShift,
    };
  }, [invigilatorWorkloads, invigilators.length]);

  const conflictingCourseIds = useMemo(() => {
    const set = new Set<string>();
    for (const v of violations) {
      for (const cid of v.courseIds) set.add(cid);
    }
    return set;
  }, [violations]);

  const departments = useMemo(
    () => Array.from(new Set(courses.map((c) => c.department))).sort(),
    [courses],
  );

  const groupedDays = useMemo(() => {
    const byDate = new Map<string, TimeSlot[]>();
    for (const t of timeslots) {
      const list = byDate.get(t.date) ?? [];
      list.push(t);
      byDate.set(t.date, list);
    }
    return Array.from(byDate.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [timeslots]);

  const unscheduledCourses = useMemo(
    () => courses.filter((c) => !scheduleMap.has(c.id)),
    [courses, scheduleMap],
  );

  const pendingPreferencesCount = useMemo(
    () => preferences.filter((p) => p.status === 'PENDING').length,
    [preferences],
  );

  const approvedPreferencesCount = useMemo(
    () => preferences.filter((p) => p.status === 'APPROVED').length,
    [preferences],
  );

  const visibleRequests = useMemo(() => {
    const sorted = [...preferences].sort((a, b) => {
      if (a.status === 'PENDING' && b.status !== 'PENDING') return -1;
      if (a.status !== 'PENDING' && b.status === 'PENDING') return 1;
      return b.id - a.id;
    });
    return requestsFilter === 'PENDING'
      ? sorted.filter((p) => p.status === 'PENDING')
      : sorted;
  }, [preferences, requestsFilter]);

  const handlePreferenceAction = async (id: number, status: PreferenceStatus) => {
    setUpdatingPrefId(id);
    try {
      await onUpdatePreferenceStatus(id, status);
    } finally {
      setUpdatingPrefId(null);
    }
  };

  const handleTogglePin = async (courseId: string) => {
    const next = schedule.map((s) =>
      s.courseId === courseId ? { ...s, isPinned: !s.isPinned } : s,
    );
    await onUpdateSchedule(next, true);
  };

  const handleDropOnSlot = async (targetSlotId: string) => {
    setDropTargetSlotId(null);
    if (!dragCourseId) return;
    const item = scheduleMap.get(dragCourseId);
    const course = courseMap.get(dragCourseId);
    if (!item || !course || item.isPinned || item.timeslotId === targetSlotId) {
      setDragCourseId(null);
      return;
    }

    // Pick best available compatible room in targetSlotId
    const occupiedInTarget = new Set<string>();
    for (const s of schedule) {
      if (s.timeslotId !== targetSlotId || s.courseId === dragCourseId) continue;
      const allocs = s.allocations && s.allocations.length > 0 ? s.allocations : [{ roomId: s.roomId }];
      for (const a of allocs) occupiedInTarget.add(a.roomId);
    }
    const isRoomCompatible = (r: Room) =>
      (!course.campus || !r.campus || r.campus === course.campus) &&
      (!course.requiredRoomType ||
        course.requiredRoomType === 'ANY' ||
        r.roomType === course.requiredRoomType) &&
      (!course.requiresGroundFloor || r.isGroundFloor);

    const sortedRooms = [...rooms].sort((a, b) => a.capacity - b.capacity);
    const bestRoom =
      sortedRooms.find(
        (r) => !occupiedInTarget.has(r.id) && isRoomCompatible(r) && r.capacity >= course.enrolledCount,
      ) ||
      sortedRooms.find((r) => !occupiedInTarget.has(r.id) && isRoomCompatible(r)) ||
      sortedRooms.find((r) => !occupiedInTarget.has(r.id) && r.capacity >= course.enrolledCount) ||
      roomMap.get(item.roomId) ||
      sortedRooms[0];

    if (!bestRoom) {
      setDragCourseId(null);
      return;
    }

    const next = schedule.map((s) =>
      s.courseId === dragCourseId
        ? {
            ...s,
            timeslotId: targetSlotId,
            roomId: bestRoom.id,
            allocations: [
              {
                roomId: bestRoom.id,
                assignedSeats: course.enrolledCount,
                studentRangeStart: 1,
                studentRangeEnd: course.enrolledCount,
                invigilatorId: s.invigilatorId,
              },
            ],
            assignedBy: 'manual' as const,
            wasRepaired: false,
          }
        : s,
    );
    setDragCourseId(null);
    await onUpdateSchedule(next, true);
  };

  const openEditModal = (exam: ScheduledExam) => {
    setEditingExam(exam);
    setEditSlotId(exam.timeslotId);
    setEditRoomId(exam.roomId);
  };

  const saveEditModal = async () => {
    if (!editingExam) return;
    const course = courseMap.get(editingExam.courseId);
    const enrolled = course?.enrolledCount ?? 0;
    const exists = schedule.some((s) => s.courseId === editingExam.courseId);
    const preserveSplit =
      editingExam.allocations &&
      editingExam.allocations.length > 1 &&
      editRoomId === editingExam.roomId;

    const updatedItem: ScheduledExam = {
      ...editingExam,
      timeslotId: editSlotId,
      roomId: editRoomId,
      allocations: preserveSplit
        ? editingExam.allocations
        : [
            {
              roomId: editRoomId,
              assignedSeats: enrolled,
              studentRangeStart: 1,
              studentRangeEnd: enrolled,
              invigilatorId: editingExam.invigilatorId,
            },
          ],
      assignedBy: 'manual',
      wasRepaired: false,
    };
    const next = exists
      ? schedule.map((s) => (s.courseId === editingExam.courseId ? updatedItem : s))
      : [...schedule, updatedItem];
    setEditingExam(null);
    await onUpdateSchedule(next, true);
  };

  const handleExportMasterCsv = () => {
    const rows = resolveScheduleRows(schedule, courses, rooms, timeslots, { invigilators, lang });
    downloadScheduleCsv('examflow-master-timetable.csv', rows);
    onNotify?.(
      'success',
      lang === 'am' ? 'ዋናው CSV ሰንጠረዥ ወርዷል' : 'Master CSV exported',
      `${rows.length} room allocations saved to examflow-master-timetable.csv`,
    );
  };

  const handleExportMasterIcs = () => {
    const rows = resolveScheduleRows(schedule, courses, rooms, timeslots, { invigilators, lang });
    downloadScheduleIcs('examflow-master-timetable.ics', 'ExamFlow Master Exam Schedule', rows);
    onNotify?.(
      'success',
      lang === 'am' ? 'ዋናው ካላንደር (.ics) ወርዷል' : 'Master Calendar (.ics) exported',
      `${rows.length} sessions saved to examflow-master-timetable.ics`,
    );
  };

  const filteredCourses = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return courses.filter((c) => {
      const matchesDept = deptFilter === 'all' || c.department === deptFilter;
      const matchesQuery =
        !q ||
        c.code.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.instructor.toLowerCase().includes(q);
      return matchesDept && matchesQuery;
    });
  }, [courses, searchQuery, deptFilter]);

  const filteredEnrollments = useMemo(() => {
    const studentMap = new Map(students.map((s) => [s.id, s]));
    const q = searchQuery.toLowerCase();
    const list = enrollments
      .map((e) => ({
        ...e,
        student: studentMap.get(e.studentId),
        course: courseMap.get(e.courseId),
      }))
      .filter((item) => item.student && item.course);

    if (!q) return list.slice(0, 120);
    return list
      .filter(
        (item) =>
          item.student!.studentNumber.toLowerCase().includes(q) ||
          item.student!.fullName.toLowerCase().includes(q) ||
          item.course!.code.toLowerCase().includes(q) ||
          item.course!.title.toLowerCase().includes(q),
      )
      .slice(0, 120);
  }, [enrollments, students, courseMap, searchQuery]);

  const submitCourseForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!courseForm?.code || !courseForm?.title) return;
    await onSaveCourse(courseForm);
    setCourseForm(null);
  };

  const submitRoomForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!roomForm?.name || !roomForm?.capacity) return;
    await onSaveRoom(roomForm);
    setRoomForm(null);
  };

  const submitSlotForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!slotForm?.date || !slotForm?.startTime || !slotForm?.endTime) return;
    await onSaveTimeslot(slotForm);
    setSlotForm(null);
  };

  const submitInvigilatorForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!invForm?.staffCode || !invForm?.fullName) return;
    await onSaveInvigilator(invForm);
    setInvForm(null);
  };

  const submitEnrollmentForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!enrollForm.studentNumber.trim() || !enrollForm.courseId) return;
    await onAddEnrollment(
      enrollForm.studentNumber.trim(),
      enrollForm.studentName.trim(),
      enrollForm.courseId,
    );
    setEnrollForm((prev) => ({ ...prev, studentNumber: '', studentName: '' }));
  };

  return (
    <div className="mx-auto max-w-[1440px] px-3 py-5 sm:px-6 sm:py-6 lg:px-8">
      {/* Workspace Header & Tab Switcher */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4 border-b border-[#B8C7E8] pb-4 dark:border-slate-800">
        <div className="min-w-0">
          <h1 className="font-display text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
            {t.wsTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {lang === 'am'
              ? 'የፈተና ሰንጠረዦችን፣ ካምፓሶችን፣ አዳራሾችን እና የተጠቃሚ ጥያቄዎችን ያስተዳድሩ።'
              : 'Manage exam timetables, multi-campus halls, proctor workloads, and outage recovery.'}
          </p>
        </div>

        <div className="flex w-full flex-col items-start gap-2 sm:w-auto sm:items-end">
          {(onOpenAuthModal || onOpenSecurityModal) && (
            <div className="flex flex-wrap items-center gap-2">
              {isCoordinatorUnlocked ? (
                <button
                  type="button"
                  onClick={onOpenSecurityModal}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 whitespace-nowrap cursor-pointer transition-colors dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/60"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-[#10B981]" />
                  {lang === 'am' ? 'አስተባባሪ ተከፍቷል' : 'Coordinator Unlocked'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenAuthModal}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-[#4F46E5] hover:bg-indigo-100 whitespace-nowrap cursor-pointer transition-colors dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-[#38BDF8] dark:hover:bg-indigo-950/80"
                >
                  <Lock className="h-3.5 w-3.5" />
                  {bootstrapRequired
                    ? lang === 'am'
                      ? 'የአስተባባሪ መዳረሻ ይያዙ'
                      : 'Claim Coordinator Access'
                    : lang === 'am'
                      ? 'ለማስተካከል ይክፈቱ'
                      : 'Unlock to Edit'}
                </button>
              )}
              {onOpenSecurityModal && (
                <button
                  type="button"
                  onClick={onOpenSecurityModal}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#C3D2EC] bg-[#EFF4FD] px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-[#E2EAF9] whitespace-nowrap cursor-pointer dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-[#4F46E5] dark:text-[#38BDF8]" />
                  {lang === 'am' ? 'ደህንነት' : 'Safeguards'}
                </button>
              )}
            </div>
          )}

          {/* Segmented Tab Controls */}
          <div className="flex w-full max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-[#B8C7E8] bg-[#D7E2F7] p-1 sm:w-auto dark:border-slate-700/80 dark:bg-slate-800/80">
            {(
              [
                ['timetable', t.wsTabGrid],
                ['courses', `${t.wsTabCourses} (${courses.length})`],
                ['rooms', `${t.wsTabRooms} (${rooms.length})`],
                ['proctors', `${t.wsTabProctors} (${invigilators.length})`],
                ['timeslots', `${lang === 'am' ? 'ክፍለ ጊዜያት' : 'Time Slots'} (${timeslots.length})`],
                ['enrollments', `${lang === 'am' ? 'ምዝገባዎች' : 'Enrollments'} (${enrollments.length})`],
              ] as Array<[WorkspaceTab, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  activeTab === id
                    ? 'bg-[#4F46E5] text-white shadow-xs dark:bg-[#1E293B] dark:text-[#38BDF8]'
                    : 'text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* TAB 1: TIMETABLE GRID */}
      {activeTab === 'timetable' && (
        <div className="mt-6 space-y-5">
          {/* Action Toolbar */}
          <div className="no-print surface-elevated flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-4 dark:border-slate-800/80 dark:bg-[#111827]/80 dark:backdrop-blur-md">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onSolve(false)}
                disabled={isSolving}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#2563EB] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-all duration-150 hover:-translate-y-px hover:opacity-95 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer dark:from-[#6366F1] dark:to-[#0EA5E9]"
              >
                <Play className="h-3.5 w-3.5" />
                {isSolving ? t.wsRunningSolver : t.wsRunSolver}
              </button>

              <button
                type="button"
                onClick={() => onSolve(true)}
                disabled={isSolving}
                title="Re-solve all courses including pinned items"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs font-medium text-slate-700 hover:bg-[#D7E2F7] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer dark:border-slate-700 dark:bg-transparent dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {lang === 'am' ? 'ሁሉንም እንደገና አስላ' : 'Re-Solve All'}
              </button>

              <div className="h-5 w-px bg-[#B8C7E8] dark:bg-slate-700" />

              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs font-medium text-slate-700 hover:bg-[#D7E2F7] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer dark:border-slate-700 dark:bg-transparent dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Undo2 className="h-3.5 w-3.5" />
                {lang === 'am' ? 'መልስ' : 'Undo'} {undoCount > 0 ? `(${undoCount})` : ''}
              </button>

              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs font-medium text-slate-700 hover:bg-[#D7E2F7] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer dark:border-slate-700 dark:bg-transparent dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Redo2 className="h-3.5 w-3.5" />
                {lang === 'am' ? 'ድገም' : 'Redo'} {redoCount > 0 ? `(${redoCount})` : ''}
              </button>

              <button
                type="button"
                onClick={onResetSeed}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs font-medium text-slate-700 hover:bg-[#D7E2F7] whitespace-nowrap shrink-0 cursor-pointer dark:border-slate-700 dark:bg-transparent dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t.resetSeed}
              </button>

              <button
                type="button"
                onClick={() => setShowRequestsDrawer(true)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  pendingPreferencesCount > 0
                    ? 'border-indigo-300 bg-indigo-50 text-[#4F46E5] hover:bg-indigo-100 dark:border-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300 dark:hover:bg-indigo-950/80'
                    : 'border-[#B8C7E8] bg-[#E2EAF9] text-slate-700 hover:bg-[#D7E2F7] dark:border-slate-700 dark:bg-transparent dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <Inbox className="h-3.5 w-3.5" />
                {t.wsRequestsQueue}
                {pendingPreferencesCount > 0 && (
                  <span className="font-mono rounded-md bg-[#4F46E5] px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums dark:bg-[#6366F1]">
                    {pendingPreferencesCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowRepairModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/80 px-3 py-2 text-xs font-semibold text-[#EF4444] hover:bg-rose-100 whitespace-nowrap shrink-0 cursor-pointer transition-colors dark:border-rose-900/70 dark:bg-rose-950/30 dark:text-rose-300 dark:hover:bg-rose-950/50"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                {t.wsEmergencyRepair}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center rounded-xl border border-[#B8C7E8] bg-[#D7E2F7] p-0.5 dark:border-slate-700/80 dark:bg-slate-800/80">
                <button
                  type="button"
                  onClick={() => setGridMode('slots')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                    gridMode === 'slots'
                      ? 'bg-[#4F46E5] text-white shadow-xs dark:bg-[#1E293B] dark:text-[#38BDF8]'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {t.wsTabGrid}
                </button>
                <button
                  type="button"
                  onClick={() => setGridMode('rooms')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                    gridMode === 'rooms'
                      ? 'bg-[#4F46E5] text-white shadow-xs dark:bg-[#1E293B] dark:text-[#38BDF8]'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {t.wsTabMatrix}
                </button>
              </div>

              <button
                type="button"
                onClick={handleExportMasterCsv}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs font-medium text-slate-700 hover:bg-[#D7E2F7] whitespace-nowrap shrink-0 cursor-pointer dark:border-slate-700 dark:bg-transparent dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={handleExportMasterIcs}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs font-medium text-slate-700 hover:bg-[#D7E2F7] whitespace-nowrap shrink-0 cursor-pointer dark:border-slate-700 dark:bg-transparent dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Calendar className="h-3.5 w-3.5" />
                .ics
              </button>
              <button
                type="button"
                onClick={() => {
                  onNotify?.(
                    'info',
                    lang === 'am' ? 'የPDF ማተሚያ ተከፍቷል' : 'Preparing master timetable PDF',
                    `${schedule.length} scheduled exams ready to print.`,
                  );
                  window.print();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs font-medium text-slate-700 hover:bg-[#D7E2F7] whitespace-nowrap shrink-0 cursor-pointer dark:border-slate-700 dark:bg-transparent dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Printer className="h-3.5 w-3.5" />
                Print PDF
              </button>
            </div>
          </div>

          {/* Metrics & Real-Time Conflict Banner */}
          <div className="surface-elevated grid grid-cols-2 gap-4 rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-4 sm:grid-cols-3 lg:grid-cols-6 dark:border-slate-800/80 dark:bg-[#111827]/80 dark:backdrop-blur-md">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Constraint Health</p>
              {violations.length === 0 ? (
                <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-[#10B981]">
                  <CheckCircle2 className="h-4 w-4" />0 Conflicts
                </p>
              ) : (
                <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-[#EF4444]">
                  <AlertTriangle className="h-4 w-4" />
                  {violations.length} Violation{violations.length === 1 ? '' : 's'}
                </p>
              )}
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Assigned / Splits</p>
              <p className="font-mono mt-1 text-sm font-semibold text-slate-900 tabular-nums dark:text-white">
                {schedule.length}/{courses.length}
                {metrics && metrics.splitCoursesCount > 0 && (
                  <span className="ml-1.5 text-xs font-medium text-[#0284C7] dark:text-[#38BDF8]">
                    ({metrics.splitCoursesCount} split)
                  </span>
                )}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Solve Time</p>
              <p className="font-mono mt-1 text-sm font-semibold text-slate-900 tabular-nums dark:text-white">
                {metrics ? `${metrics.solveTimeMs.toFixed(2)} ms` : '—'}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Room Utilization</p>
              <p className="font-mono mt-1 text-sm font-semibold text-slate-900 tabular-nums dark:text-white">
                {roomUtilizationPct.toFixed(1)}%
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Student Fatigue</p>
              <p className="font-mono mt-1 text-sm font-semibold text-slate-900 tabular-nums dark:text-white">
                {metrics ? `${metrics.studentFatigueScore} score` : '—'}
                {metrics && (
                  <span className="ml-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">
                    ({metrics.backToBackStudentCount} B2B)
                  </span>
                )}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Proctors & Prefs</p>
              <p className="font-mono mt-1 text-sm font-semibold text-[#10B981] tabular-nums">
                {proctorStats.activeCount}/{proctorStats.totalCount} active ·{' '}
                {metrics ? `${metrics.preferencesHonoredPct.toFixed(0)}%` : '—'}
              </p>
            </div>
          </div>

          {/* Student Wellness Rule Optimizer Strip */}
          <div className="no-print surface-elevated flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] px-4 py-3 dark:border-slate-800/80 dark:bg-[#111827]/80 dark:backdrop-blur-md">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                <HeartPulse className="h-4 w-4 text-[#0EA5E9] dark:text-[#38BDF8]" />
                {lang === 'am' ? 'የተማሪ እረፍት ህግ፡' : 'Student Wellness Rule:'}
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={wellnessConfig.avoidBackToBack}
                  onChange={(e) =>
                    onUpdateWellnessConfig({
                      ...wellnessConfig,
                      avoidBackToBack: e.target.checked,
                    })
                  }
                  className="accent-[#4F46E5]"
                />
                {t.wsWellnessAvoidB2B}
              </label>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                <span>{t.wsWellnessMaxPerDay}:</span>
                <select
                  value={wellnessConfig.maxExamsPerDay}
                  onChange={(e) =>
                    onUpdateWellnessConfig({
                      ...wellnessConfig,
                      maxExamsPerDay: Number(e.target.value),
                    })
                  }
                  className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-2.5 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
                >
                  <option value={1}>1 / day</option>
                  <option value={2}>2 / day</option>
                  <option value={3}>3 / day</option>
                </select>
              </label>

              <button
                type="button"
                onClick={() => onSolve(false)}
                disabled={isSolving}
                className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-[#4F46E5] hover:bg-indigo-100 disabled:opacity-50 cursor-pointer dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300"
              >
                {lang === 'am' ? 'ክፍተት አስተካክል' : 'Optimize Spacing'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-4 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
              <span>
                Back-to-Back Pairs:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {metrics?.backToBackStudentCount ?? 0}
                </strong>
              </span>
              <span>
                Over Daily Limit:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {metrics?.overDailyLimitStudentCount ?? 0}
                </strong>
              </span>
              <span>
                Fatigue Score:{' '}
                <strong className="text-[#0284C7] dark:text-[#38BDF8]">
                  {metrics?.studentFatigueScore ?? 0}
                </strong>
              </span>
            </div>
          </div>

          {/* Emergency Minimal-Disruption Repair Result Banner */}
          {lastRepairReport && lastRepairReport !== dismissedRepairReport && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/70 dark:bg-emerald-950/25">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                  <ShieldAlert className="h-4 w-4 text-[#10B981]" />
                  Minimal-Disruption Repair Complete:{' '}
                  <span className="font-mono tabular-nums">
                    {lastRepairReport.repairedDeltas.length} relocated ·{' '}
                    {lastRepairReport.untouchedCount} locked untouched
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setDismissedRepairReport(lastRepairReport)}
                  className="text-xs font-medium text-emerald-800 hover:underline cursor-pointer dark:text-emerald-300"
                >
                  Dismiss
                </button>
              </div>
              {lastRepairReport.repairedDeltas.length > 0 && (
                <div className="mt-2.5 grid grid-cols-1 gap-2 md:grid-cols-2">
                  {lastRepairReport.repairedDeltas.map((delta) => (
                    <div
                      key={delta.courseId}
                      className="rounded-xl border border-emerald-200/80 bg-[#EFF4FD] px-3 py-2 text-xs dark:border-emerald-900/50 dark:bg-[#111827]"
                    >
                      <span className="font-mono font-bold text-[#4F46E5] dark:text-[#6366F1]">
                        {delta.courseCode}
                      </span>{' '}
                      <span className="text-slate-500 dark:text-slate-400">
                        {delta.previousTimeslotLabel} ({delta.previousRooms.join(' + ')})
                      </span>{' '}
                      →{' '}
                      <span className="font-semibold text-[#10B981]">
                        {delta.newTimeslotLabel} ({delta.newRooms.join(' + ')})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Proctor Workload Summary Card */}
          <div className="no-print surface-elevated rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-4 dark:border-slate-800/80 dark:bg-[#111827]/80 dark:backdrop-blur-md">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Users className="h-4 w-4 text-[#4F46E5] dark:text-[#6366F1]" />
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    Proctor Workload Summary
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {proctorStats.activeCount} invigilators assigned across{' '}
                    {schedule.reduce(
                      (acc, s) => acc + (s.allocations?.length ? s.allocations.length : 1),
                      0,
                    )}{' '}
                    room sessions · Balanced shift range {proctorStats.minShift}–
                    {proctorStats.maxShift} shifts
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setActiveTab('proctors')}
                  className="text-xs font-semibold text-[#4F46E5] hover:underline cursor-pointer dark:text-[#6366F1]"
                >
                  Manage Proctors
                </button>
                <button
                  type="button"
                  onClick={() => setShowProctorSummary((prev) => !prev)}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer dark:text-slate-400 dark:hover:text-white"
                >
                  {showProctorSummary ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            {showProctorSummary && (
              <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-[#C3D2EC] pt-3 sm:grid-cols-4 lg:grid-cols-6 dark:border-slate-700/70">
                {invigilatorWorkloads.slice(0, 12).map((w) => {
                  const pct = Math.min(
                    100,
                    Math.round((w.assignedShifts / Math.max(1, w.invigilator.maxShifts)) * 100),
                  );
                  return (
                    <div
                      key={w.invigilator.id}
                      className="rounded-lg border border-[#C3D2EC] bg-[#E2EAF9] p-2.5 text-xs dark:border-slate-700/70 dark:bg-[#0B1120]"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
                          {w.invigilator.fullName.replace(/^Dr\. |^Prof\. /, '')}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-[#4F46E5] tabular-nums dark:text-[#6366F1]">
                          {w.assignedShifts}/{w.invigilator.maxShifts}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[10px] text-slate-500 dark:text-slate-400">
                        {w.invigilator.department}
                      </p>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#C3D2EC] dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full ${
                            w.assignedShifts > w.invigilator.maxShifts
                              ? 'bg-[#EF4444]'
                              : 'bg-[#10B981]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {violations.length > 0 && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-900/70 dark:bg-rose-950/30">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-rose-800 dark:text-rose-200">
                  <AlertTriangle className="h-4 w-4 text-[#EF4444]" />
                  Real-Time Conflict Alert ({violations.length})
                </div>
                <button
                  type="button"
                  onClick={() => onSolve(false)}
                  className="rounded-lg bg-[#EF4444] px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-600 cursor-pointer"
                >
                  Auto-Resolve Unpinned
                </button>
              </div>
              <ul className="mt-2 space-y-1 text-xs text-rose-700 dark:text-rose-300">
                {violations.slice(0, 6).map((v, idx) => (
                  <li key={idx}>
                    • {v.message}
                    {v.sampleStudentIds && v.sampleStudentIds.length > 0
                      ? ` (e.g. ${v.sampleStudentIds.join(', ')})`
                      : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {metrics?.failureReason && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/30 dark:text-amber-200">
              {metrics.failureReason}
            </div>
          )}

          {/* Filter Bar */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter course code, title, instructor..."
                className="w-full rounded-xl border border-[#B8C7E8] bg-[#EFF4FD] py-2 pr-3 pl-9 text-xs text-slate-800 placeholder:text-slate-500 focus:border-[#4F46E5] focus:outline-none dark:border-slate-700 dark:bg-[#111827]/80 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="dept-filter" className="text-xs text-slate-600 dark:text-slate-400">
                Department:
              </label>
              <select
                id="dept-filter"
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="rounded-xl border border-[#B8C7E8] bg-[#EFF4FD] px-3 py-1.5 text-xs text-slate-800 focus:border-[#4F46E5] focus:outline-none dark:border-slate-700 dark:bg-[#111827]/80 dark:text-slate-100"
              >
                <option value="all">All Departments</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Unscheduled Courses Tray (if any) */}
          {unscheduledCourses.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/20">
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                Unscheduled Courses ({unscheduledCourses.length}) — Click Edit to assign manually or
                re-run solver:
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {unscheduledCourses.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      openEditModal({
                        courseId: c.id,
                        timeslotId: timeslots[0]?.id || '',
                        roomId: rooms[0]?.id || '',
                        isPinned: false,
                        assignedBy: 'manual',
                      })
                    }
                    className="rounded-xl border border-amber-300 bg-[#EFF4FD] px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-amber-100 cursor-pointer dark:border-amber-700 dark:bg-[#111827] dark:text-slate-100"
                  >
                    <span className="font-mono font-semibold">{c.code}</span> · {c.enrolledCount}{' '}
                    seats
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* SLOT GRID MODE */}
          {gridMode === 'slots' && (
            <div className="space-y-6">
              {groupedDays.map(([date, daySlots]) => (
                <section
                  key={date}
                  className="surface-elevated rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-5 dark:border-slate-800/80 dark:bg-[#111827]/80 dark:backdrop-blur-md"
                >
                  <div className="mb-4 flex items-center justify-between border-b border-[#C3D2EC] pb-3 dark:border-slate-800">
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                      Exam Day · <span className="font-mono">{date}</span>
                    </h2>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Drag unpinned exam cards between sessions to test conflict checking
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                    {daySlots.map((slot) => {
                      const slotExams = schedule
                        .filter((s) => s.timeslotId === slot.id)
                        .filter((s) => {
                          const c = courseMap.get(s.courseId);
                          if (!c) return false;
                          const matchesDept = deptFilter === 'all' || c.department === deptFilter;
                          const q = searchQuery.toLowerCase();
                          const matchesQ =
                            !q ||
                            c.code.toLowerCase().includes(q) ||
                            c.title.toLowerCase().includes(q) ||
                            c.instructor.toLowerCase().includes(q);
                          return matchesDept && matchesQ;
                        });

                      const isDropTarget = dropTargetSlotId === slot.id;

                      return (
                        <div
                          key={slot.id}
                          onDragOver={(e) => {
                            e.preventDefault();
                            setDropTargetSlotId(slot.id);
                          }}
                          onDragLeave={() => setDropTargetSlotId(null)}
                          onDrop={(e) => {
                            e.preventDefault();
                            handleDropOnSlot(slot.id);
                          }}
                          className={`flex min-h-[180px] flex-col rounded-lg border p-3 transition-colors ${
                            isDropTarget
                              ? 'border-[#4F46E5] bg-indigo-100/80 dark:border-[#6366F1] dark:bg-indigo-950/30'
                              : 'border-[#C3D2EC] bg-[#E2EAF9] dark:border-slate-800 dark:bg-[#090E1A]/75'
                          }`}
                        >
                          <div className="mb-2.5 flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-slate-800 truncate dark:text-slate-200">
                              {formatEthiopianTime(slot.startTime, slot.endTime, lang)}
                            </span>
                            <span className="font-mono text-slate-500 tabular-nums shrink-0 dark:text-slate-400">
                              {slotExams.length} {lang === 'am' ? 'ፈተና' : `exam${slotExams.length === 1 ? '' : 's'}`}
                            </span>
                          </div>

                          <div className="space-y-2">
                            {slotExams.map((exam) => {
                              const course = courseMap.get(exam.courseId);
                              if (!course) return null;

                              const allocs =
                                exam.allocations && exam.allocations.length > 0
                                  ? exam.allocations
                                  : [
                                      {
                                        roomId: exam.roomId,
                                        assignedSeats: course.enrolledCount,
                                        studentRangeStart: 1,
                                        studentRangeEnd: course.enrolledCount,
                                        invigilatorId: exam.invigilatorId,
                                      },
                                    ];

                              const totalCap = allocs.reduce(
                                (sum, a) => sum + (roomMap.get(a.roomId)?.capacity ?? 0),
                                0,
                              );
                              const isSplit = allocs.length > 1;
                              const hasConflict = conflictingCourseIds.has(course.id);
                              const overCap = course.enrolledCount > Math.max(1, totalCap);
                              const highFill = course.enrolledCount / Math.max(1, totalCap) >= 0.92;

                              return (
                                <div
                                  key={exam.courseId}
                                  draggable={!exam.isPinned}
                                  onDragStart={() => setDragCourseId(exam.courseId)}
                                  onDragEnd={() => {
                                    setDragCourseId(null);
                                    setDropTargetSlotId(null);
                                  }}
                                  className={`print-only-card rounded-lg border bg-[#F5F8FE] p-3 transition-all duration-150 hover:-translate-y-px hover:shadow-xs dark:bg-[#111827] ${
                                    hasConflict || overCap
                                      ? 'border-[#EF4444] dark:border-rose-500'
                                      : exam.wasRepaired
                                        ? 'border-amber-400 dark:border-amber-500'
                                        : exam.isPinned
                                          ? 'border-[#4F46E5] dark:border-[#6366F1]'
                                          : 'border-[#C3D2EC] hover:border-[#94A9D6] dark:border-slate-800 dark:hover:border-slate-700'
                                  } ${exam.isPinned ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'}`}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-mono text-xs font-bold text-[#4F46E5] dark:text-[#6366F1]">
                                          {course.code}
                                        </span>
                                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                          {course.department} · {course.campus}
                                        </span>
                                        {isSplit && (
                                          <span className="inline-flex items-center gap-0.5 rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#0284C7] dark:bg-sky-950/60 dark:text-[#38BDF8]">
                                            <Split className="h-2.5 w-2.5" />
                                            {t.wsSplitBadge} ({allocs.length})
                                          </span>
                                        )}
                                        {exam.wasRepaired && (
                                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                                            {t.wsRescheduledBadge}
                                          </span>
                                        )}
                                      </div>
                                      <p className="mt-0.5 truncate text-xs font-semibold text-slate-900 dark:text-white">
                                        {course.title}
                                      </p>
                                    </div>

                                    <div className="no-print flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => handleTogglePin(exam.courseId)}
                                        title={exam.isPinned ? 'Unpin exam' : 'Pin / lock exam'}
                                        className={`rounded p-1 cursor-pointer ${
                                          exam.isPinned
                                            ? 'text-[#4F46E5] dark:text-[#6366F1]'
                                            : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                                        }`}
                                      >
                                        {exam.isPinned ? (
                                          <Lock className="h-3.5 w-3.5" />
                                        ) : (
                                          <Unlock className="h-3.5 w-3.5" />
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => openEditModal(exam)}
                                        title="Edit slot or room"
                                        className="rounded p-1 text-slate-400 hover:text-slate-700 cursor-pointer dark:hover:text-slate-200"
                                      >
                                        <Edit3 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </div>

                                  {/* Room Allocations & Assigned Proctors */}
                                  <div className="mt-2 space-y-1">
                                    {allocs.map((alloc, idx) => {
                                      const rm = roomMap.get(alloc.roomId);
                                      const invName =
                                        alloc.invigilatorName ??
                                        (alloc.invigilatorId
                                          ? invMap.get(alloc.invigilatorId)?.fullName
                                          : undefined);
                                      const rangeText =
                                        alloc.studentNumberStart && alloc.studentNumberEnd
                                          ? `${alloc.studentNumberStart}–${alloc.studentNumberEnd}`
                                          : `${alloc.assignedSeats} seats`;
                                      return (
                                        <div
                                          key={`${alloc.roomId}-${idx}`}
                                          className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300"
                                        >
                                          <span className="truncate">
                                            {rm?.name ?? alloc.roomId}
                                            {isSplit ? ` (${rangeText})` : ''}
                                            {invName ? ` · ${invName.replace(/^Dr\. |^Prof\. /, '')}` : ''}
                                          </span>
                                          <span
                                            className={`font-mono tabular-nums font-medium shrink-0 ${
                                              overCap
                                                ? 'text-[#EF4444]'
                                                : highFill
                                                  ? 'text-[#F59E0B]'
                                                  : 'text-slate-600 dark:text-slate-300'
                                            }`}
                                          >
                                            {alloc.assignedSeats}/{rm?.capacity ?? '?'}
                                          </span>
                                        </div>
                                      );
                                    })}
                                  </div>

                                  {/* Constraint / Feature Tags */}
                                  {(course.requiredRoomType !== 'ANY' ||
                                    course.requiresGroundFloor ||
                                    exam.matchedPreferenceId) && (
                                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] font-medium">
                                      {course.requiredRoomType === 'COMPUTER_LAB' && (
                                        <span className="inline-flex items-center gap-1 text-[#0284C7] dark:text-[#38BDF8]">
                                          <Monitor className="h-3 w-3" />
                                          Computer Lab
                                        </span>
                                      )}
                                      {course.requiredRoomType === 'DRAWING_STUDIO' && (
                                        <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400">
                                          <PenTool className="h-3 w-3" />
                                          Drawing Studio
                                        </span>
                                      )}
                                      {course.requiresGroundFloor && (
                                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                                          <Accessibility className="h-3 w-3" />
                                          Ground Floor
                                        </span>
                                      )}
                                      {exam.matchedPreferenceId && (
                                        <span
                                          title={
                                            exam.matchedPreferenceBy
                                              ? `Matched request by ${exam.matchedPreferenceBy}`
                                              : 'Matched approved preference'
                                          }
                                          className="inline-flex items-center gap-1 text-[#10B981]"
                                        >
                                          <Sparkles className="h-3 w-3 shrink-0" />
                                          Pref: {exam.matchedPreferenceBy || 'Matched'}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}

          {/* ROOM MATRIX MODE */}
          {gridMode === 'rooms' && (
            <div className="overflow-x-auto rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] dark:border-slate-800/80 dark:bg-[#111827]/80 dark:backdrop-blur-md">
              <table className="w-full min-w-[920px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#C3D2EC] bg-[#E2EAF9] dark:border-slate-700 dark:bg-[#090D16]">
                    <th className="sticky left-0 z-10 bg-[#E2EAF9] px-4 py-3 font-semibold text-slate-700 dark:bg-[#090D16] dark:text-slate-200">
                      Room (Capacity & Features)
                    </th>
                    {timeslots.map((slot) => (
                      <th
                        key={slot.id}
                        className="border-l border-[#C3D2EC] px-3 py-3 font-mono font-medium text-slate-600 whitespace-nowrap dark:border-slate-800 dark:text-slate-300"
                      >
                        <div>{slot.date}</div>
                        <div className="text-[10px] text-slate-400">
                          {formatCompactEthiopianRange(slot.startTime, slot.endTime)}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#C3D2EC] dark:divide-slate-800">
                  {rooms.map((room) => (
                    <tr key={room.id} className="hover:bg-[#E2EAF9]/60 dark:hover:bg-slate-800/30">
                      <td className="sticky left-0 z-10 bg-[#EFF4FD] px-4 py-3 font-medium text-slate-900 whitespace-nowrap dark:bg-[#1E293B] dark:text-white">
                        <div>{room.name}</div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                          {room.campus} · Cap {room.capacity} · {translateRoomType(room.roomType, lang)}
                          {room.isGroundFloor ? ` · ${t.wsGroundFloor}` : ''}
                        </div>
                      </td>
                      {timeslots.map((slot) => {
                        const cellEntries = schedule
                          .filter((s) => s.timeslotId === slot.id)
                          .flatMap((s) => {
                            const allocs =
                              s.allocations && s.allocations.length > 0
                                ? s.allocations
                                : [
                                    {
                                      roomId: s.roomId,
                                      assignedSeats: courseMap.get(s.courseId)?.enrolledCount ?? 0,
                                      studentRangeStart: 1,
                                      studentRangeEnd: courseMap.get(s.courseId)?.enrolledCount ?? 0,
                                      invigilatorId: s.invigilatorId,
                                    },
                                  ];
                            const idx = allocs.findIndex((a) => a.roomId === room.id);
                            if (idx === -1) return [];
                            return [
                              {
                                exam: s,
                                alloc: allocs[idx],
                                splitIndex: idx + 1,
                                splitTotal: allocs.length,
                              },
                            ];
                          });
                        return (
                          <td
                            key={slot.id}
                            className="border-l border-[#C3D2EC] px-2.5 py-2 align-top dark:border-slate-800"
                          >
                            {cellEntries.map(({ exam: ex, alloc, splitIndex, splitTotal }) => {
                              const c = courseMap.get(ex.courseId);
                              if (!c) return null;
                              const isConflict =
                                conflictingCourseIds.has(c.id) || cellEntries.length > 1;
                              const invName =
                                alloc.invigilatorName ??
                                (alloc.invigilatorId
                                  ? invMap.get(alloc.invigilatorId)?.fullName
                                  : undefined);
                              return (
                                <button
                                  key={ex.courseId}
                                  type="button"
                                  onClick={() => openEditModal(ex)}
                                  className={`w-full rounded border px-2 py-1.5 text-left cursor-pointer ${
                                    isConflict
                                      ? 'border-[#EF4444] bg-rose-50 text-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
                                      : ex.wasRepaired
                                        ? 'border-emerald-300 bg-emerald-50/70 text-slate-900 dark:border-emerald-700 dark:bg-emerald-950/30 dark:text-slate-100'
                                        : 'border-indigo-200 bg-indigo-50/70 text-slate-900 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-slate-100'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-mono text-[11px] font-bold text-[#4F46E5] dark:text-[#6366F1]">
                                      {c.code}
                                      {splitTotal > 1 ? ` (${splitIndex}/${splitTotal})` : ''}
                                    </span>
                                    {ex.matchedPreferenceId && (
                                      <Sparkles
                                        className="h-3 w-3 shrink-0 text-[#10B981]"
                                        aria-label="Preference Matched"
                                      />
                                    )}
                                  </div>
                                  <div className="font-mono text-[10px] text-slate-600 tabular-nums dark:text-slate-300">
                                    {alloc.assignedSeats}/{room.capacity}
                                  </div>
                                  {invName && (
                                    <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                                      {invName.replace(/^Dr\. |^Prof\. /, '')}
                                    </div>
                                  )}
                                </button>
                              );
                            })}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: COURSES CRUD */}
      {activeTab === 'courses' && (
        <div className="mt-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search courses..."
                className="w-full rounded-xl border border-[#B8C7E8] bg-[#EFF4FD] py-2 pr-3 pl-9 text-xs dark:border-slate-700 dark:bg-[#111827]/80 dark:text-white"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCsvModal({ open: true, type: 'courses' })}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#C3D2EC] bg-[#EFF4FD] px-3 py-2 text-xs font-medium text-slate-700 hover:bg-[#E2EAF9] cursor-pointer dark:border-slate-700 dark:bg-[#111827]/80 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Upload className="h-3.5 w-3.5" />
                Import CSV
              </button>
              <button
                type="button"
                onClick={() =>
                  setCourseForm({
                    code: '',
                    title: '',
                    department: 'Computer Science',
                    campus: 'Main Campus',
                    instructor: '',
                    enrolledCount: 40,
                    durationMinutes: 150,
                    requiredRoomType: 'ANY',
                    requiresGroundFloor: false,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95 cursor-pointer dark:from-[#6366F1] dark:to-[#0EA5E9]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Course
              </button>
            </div>
          </div>

          {courseForm && (
            <form
              onSubmit={submitCourseForm}
              className="grid grid-cols-1 gap-3 rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-4 sm:grid-cols-6 dark:border-slate-800/80 dark:bg-[#111827]/80 dark:backdrop-blur-md"
            >
              <input
                required
                placeholder="Code (e.g. CS-450)"
                value={courseForm.code || ''}
                onChange={(e) => setCourseForm({ ...courseForm, code: e.target.value })}
                className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs font-mono dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              />
              <input
                required
                placeholder="Course Title"
                value={courseForm.title || ''}
                onChange={(e) => setCourseForm({ ...courseForm, title: e.target.value })}
                className="sm:col-span-2 rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              />
              <input
                required
                placeholder="Department"
                value={courseForm.department || ''}
                onChange={(e) => setCourseForm({ ...courseForm, department: e.target.value })}
                className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              />
              <select
                value={courseForm.campus || 'Main Campus'}
                onChange={(e) => setCourseForm({ ...courseForm, campus: e.target.value })}
                className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              >
                <option value="Main Campus">Main Campus</option>
                <option value="Technology Campus">Technology Campus</option>
                <option value="Science Campus">Science Campus</option>
              </select>
              <input
                required
                placeholder="Instructor"
                value={courseForm.instructor || ''}
                onChange={(e) => setCourseForm({ ...courseForm, instructor: e.target.value })}
                className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              />
              <input
                type="number"
                min={1}
                required
                placeholder="Enrolled"
                value={courseForm.enrolledCount || 30}
                onChange={(e) =>
                  setCourseForm({ ...courseForm, enrolledCount: Number(e.target.value) })
                }
                className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-2.5 py-2 text-xs font-mono dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              />
              <select
                value={courseForm.requiredRoomType || 'ANY'}
                onChange={(e) =>
                  setCourseForm({
                    ...courseForm,
                    requiredRoomType: e.target.value as RequiredRoomType,
                  })
                }
                className="sm:col-span-2 rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              >
                <option value="ANY">Any Standard Room</option>
                <option value="LECTURE_HALL">Lecture Hall</option>
                <option value="COMPUTER_LAB">Computer Lab Required</option>
                <option value="DRAWING_STUDIO">Drawing Studio Required</option>
              </select>
              <label className="sm:col-span-2 flex items-center gap-2 rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs text-slate-700 cursor-pointer dark:border-slate-700 dark:bg-[#090D16] dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={Boolean(courseForm.requiresGroundFloor)}
                  onChange={(e) =>
                    setCourseForm({ ...courseForm, requiresGroundFloor: e.target.checked })
                  }
                  className="accent-[#4F46E5]"
                />
                Ground Floor Accessible Required
              </label>
              <div className="sm:col-span-1 flex items-center justify-end gap-2">
                <button
                  type="submit"
                  className="rounded-xl bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white cursor-pointer dark:bg-[#6366F1]"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setCourseForm(null)}
                  className="px-2 text-xs text-slate-500 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] dark:border-slate-800/80 dark:bg-[#111827]/80 dark:backdrop-blur-md">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#C3D2EC] bg-[#E2EAF9] text-slate-700 dark:border-slate-700 dark:bg-[#090D16] dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Code</th>
                  <th className="px-4 py-3 font-semibold">Title</th>
                  <th className="px-4 py-3 font-semibold">Department</th>
                  <th className="px-4 py-3 font-semibold">Campus</th>
                  <th className="px-4 py-3 font-semibold">Instructor</th>
                  <th className="px-4 py-3 font-semibold">Room & Access Req</th>
                  <th className="px-4 py-3 text-right font-semibold">Enrolled</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C3D2EC]/70 dark:divide-slate-800">
                {filteredCourses.map((c) => (
                  <tr key={c.id} className="hover:bg-[#E2EAF9]/60 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-mono font-semibold text-[#4F46E5] dark:text-[#6366F1]">
                      {c.code}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">
                      {c.title}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      {c.department}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-slate-700 dark:text-slate-200">
                      {c.campus}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      {c.instructor}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      <span>{formatRoomTypeLabel(c.requiredRoomType)}</span>
                      {c.requiresGroundFloor && (
                        <span className="ml-2 inline-flex items-center gap-1 font-medium text-[#10B981]">
                          · Ground Floor
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {c.enrolledCount}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setCourseForm(c)}
                          aria-label={`Edit ${c.code}`}
                          className="text-slate-500 hover:text-[#4F46E5] cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCourse(c.id)}
                          aria-label={`Delete ${c.code}`}
                          className="text-slate-500 hover:text-[#EF4444] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: ROOMS CRUD */}
      {activeTab === 'rooms' && (
        <div className="mt-6 space-y-4">
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setCsvModal({ open: true, type: 'rooms' })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#C3D2EC] bg-[#EFF4FD] px-3 py-2 text-xs font-medium text-slate-700 hover:bg-[#E2EAF9] cursor-pointer dark:border-slate-700 dark:bg-[#111827]/80 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Upload className="h-3.5 w-3.5" />
              Import CSV
            </button>
            <button
              type="button"
              onClick={() =>
                setRoomForm({
                  name: '',
                  building: 'Central Hall',
                  campus: 'Main Campus',
                  capacity: 80,
                  roomType: 'LECTURE_HALL',
                  isGroundFloor: false,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95 cursor-pointer dark:from-[#6366F1] dark:to-[#0EA5E9]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Room
            </button>
          </div>

          {roomForm && (
            <form
              onSubmit={submitRoomForm}
              className="grid grid-cols-1 gap-3 rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-4 sm:grid-cols-4 lg:grid-cols-8 dark:border-slate-800/80 dark:bg-[#111827]/80 dark:backdrop-blur-md"
            >
              <input
                required
                placeholder="Room Name"
                value={roomForm.name || ''}
                onChange={(e) => setRoomForm({ ...roomForm, name: e.target.value })}
                className="sm:col-span-2 rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              />
              <input
                required
                placeholder="Building"
                value={roomForm.building || ''}
                onChange={(e) => setRoomForm({ ...roomForm, building: e.target.value })}
                className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              />
              <select
                value={roomForm.campus || 'Main Campus'}
                onChange={(e) => setRoomForm({ ...roomForm, campus: e.target.value })}
                className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              >
                <option value="Main Campus">Main Campus</option>
                <option value="Technology Campus">Technology Campus</option>
                <option value="Science Campus">Science Campus</option>
              </select>
              <input
                type="number"
                min={1}
                required
                placeholder="Capacity"
                value={roomForm.capacity || 60}
                onChange={(e) => setRoomForm({ ...roomForm, capacity: Number(e.target.value) })}
                className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs font-mono dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              />
              <select
                value={roomForm.roomType || 'LECTURE_HALL'}
                onChange={(e) =>
                  setRoomForm({
                    ...roomForm,
                    roomType: e.target.value as RoomType,
                    hasComputers: e.target.value === 'COMPUTER_LAB',
                  })
                }
                className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              >
                <option value="LECTURE_HALL">Lecture Hall</option>
                <option value="COMPUTER_LAB">Computer Lab</option>
                <option value="DRAWING_STUDIO">Drawing Studio</option>
              </select>
              <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-4 lg:col-span-2">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 whitespace-nowrap cursor-pointer dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={Boolean(roomForm.isGroundFloor)}
                    onChange={(e) =>
                      setRoomForm({ ...roomForm, isGroundFloor: e.target.checked })
                    }
                    className="accent-[#4F46E5]"
                  />
                  Ground Fl.
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="rounded-xl bg-[#4F46E5] px-3 py-2 text-xs font-semibold text-white cursor-pointer dark:bg-[#6366F1]"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoomForm(null)}
                    className="text-xs text-slate-500 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="overflow-x-auto rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] dark:border-slate-800/80 dark:bg-[#111827]/80 dark:backdrop-blur-md">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#C3D2EC] bg-[#E2EAF9] text-slate-700 dark:border-slate-700 dark:bg-[#090D16] dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Room Name</th>
                  <th className="px-4 py-3 font-semibold">Building</th>
                  <th className="px-4 py-3 font-semibold">Campus</th>
                  <th className="px-4 py-3 font-semibold">Type & Accessibility</th>
                  <th className="px-4 py-3 text-right font-semibold">Seat Capacity</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C3D2EC]/70 dark:divide-slate-800">
                {rooms.map((r) => (
                  <tr key={r.id} className="hover:bg-[#E2EAF9]/60 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">
                      {r.name}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{r.building}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-700 dark:text-slate-200">{r.campus}</td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      <span>{formatRoomTypeLabel(r.roomType)}</span>
                      {r.isGroundFloor ? (
                        <span className="ml-2 font-medium text-[#10B981]">· Ground Floor</span>
                      ) : (
                        <span className="ml-2 text-slate-400">· Upper Level</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                      {r.capacity}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setRoomForm(r)}
                          className="text-slate-500 hover:text-[#4F46E5] cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRoom(r.id)}
                          className="text-slate-500 hover:text-[#EF4444] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3B: PROCTORS / INVIGILATORS */}
      {activeTab === 'proctors' && (
        <div className="mt-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Proctors are automatically assigned without double-booking and load-balanced under
              each staff member’s shift limit.
            </p>
            <button
              type="button"
              onClick={() =>
                setInvForm({
                  staffCode: `PR-${String(invigilators.length + 101)}`,
                  fullName: '',
                  department: 'Computer Science',
                  maxShifts: 4,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95 cursor-pointer dark:from-[#6366F1] dark:to-[#0EA5E9]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Invigilator
            </button>
          </div>

          {invForm && (
            <form
              onSubmit={submitInvigilatorForm}
              className="grid grid-cols-1 gap-3 rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-4 sm:grid-cols-5 dark:border-slate-800/80 dark:bg-[#111827]/80 dark:backdrop-blur-md"
            >
              <input
                required
                placeholder="Staff Code (e.g. PR-125)"
                value={invForm.staffCode || ''}
                onChange={(e) => setInvForm({ ...invForm, staffCode: e.target.value })}
                className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs font-mono dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              />
              <input
                required
                placeholder="Full Name"
                value={invForm.fullName || ''}
                onChange={(e) => setInvForm({ ...invForm, fullName: e.target.value })}
                className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              />
              <input
                required
                placeholder="Department"
                value={invForm.department || ''}
                onChange={(e) => setInvForm({ ...invForm, department: e.target.value })}
                className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              />
              <input
                type="number"
                min={1}
                max={12}
                required
                placeholder="Max Shifts"
                value={invForm.maxShifts || 4}
                onChange={(e) => setInvForm({ ...invForm, maxShifts: Number(e.target.value) })}
                className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs font-mono dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="rounded-xl bg-[#4F46E5] px-3 py-2 text-xs font-semibold text-white cursor-pointer dark:bg-[#6366F1]"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setInvForm(null)}
                  className="text-xs text-slate-500 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] dark:border-slate-800/80 dark:bg-[#111827]/80 dark:backdrop-blur-md">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#C3D2EC] bg-[#E2EAF9] text-slate-700 dark:border-slate-700 dark:bg-[#090D16] dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Staff Code</th>
                  <th className="px-4 py-3 font-semibold">Invigilator</th>
                  <th className="px-4 py-3 font-semibold">Department</th>
                  <th className="px-4 py-3 font-semibold">Workload</th>
                  <th className="px-4 py-3 font-semibold">Assigned Sessions</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C3D2EC]/70 dark:divide-slate-800">
                {invigilatorWorkloads.map((w) => {
                  const inv = w.invigilator;
                  const pct = Math.min(
                    100,
                    Math.round((w.assignedShifts / Math.max(1, inv.maxShifts)) * 100),
                  );
                  return (
                    <tr key={inv.id} className="hover:bg-[#E2EAF9]/60 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-mono font-semibold text-[#4F46E5] dark:text-[#6366F1]">
                        {inv.staffCode}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">
                        {inv.fullName}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                        {inv.department}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                            {w.assignedShifts}/{inv.maxShifts}
                          </span>
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                            <div
                              className={`h-full rounded-full ${
                                w.assignedShifts > inv.maxShifts ? 'bg-[#EF4444]' : 'bg-[#10B981]'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                        {w.courses.length === 0 ? (
                          <span className="text-slate-400">Reserve standby</span>
                        ) : (
                          <span>
                            {w.courses
                              .map((c) => `${c.courseCode} (${c.roomName})`)
                              .join(', ')}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setInvForm(inv)}
                            className="text-slate-500 hover:text-[#4F46E5] cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteInvigilator(inv.id)}
                            className="text-slate-500 hover:text-[#EF4444] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: TIME SLOTS CRUD */}
      {activeTab === 'timeslots' && (
        <div className="mt-6 space-y-4">
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setCsvModal({ open: true, type: 'timeslots' })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#C3D2EC] bg-[#EFF4FD] px-3 py-2 text-xs font-medium text-slate-700 hover:bg-[#E2EAF9] cursor-pointer dark:border-slate-700 dark:bg-[#111827]/80 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Upload className="h-3.5 w-3.5" />
              Import CSV
            </button>
            <button
              type="button"
              onClick={() =>
                setSlotForm({ date: '2026-12-20', startTime: '09:00', endTime: '11:30' })
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95 cursor-pointer dark:from-[#6366F1] dark:to-[#0EA5E9]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Time Slot
            </button>
          </div>

          {slotForm && (
            <form
              onSubmit={submitSlotForm}
              className="grid grid-cols-1 gap-3 rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-4 sm:grid-cols-5 dark:border-slate-800/80 dark:bg-[#111827]/80 dark:backdrop-blur-md"
            >
              <input
                type="date"
                required
                value={slotForm.date || ''}
                onChange={(e) => setSlotForm({ ...slotForm, date: e.target.value })}
                className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs font-mono dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              />
              <input
                type="time"
                required
                value={slotForm.startTime || ''}
                onChange={(e) => setSlotForm({ ...slotForm, startTime: e.target.value })}
                className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs font-mono dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              />
              <input
                type="time"
                required
                value={slotForm.endTime || ''}
                onChange={(e) => setSlotForm({ ...slotForm, endTime: e.target.value })}
                className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs font-mono dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              />
              <input
                placeholder="Label (optional)"
                value={slotForm.label || ''}
                onChange={(e) => setSlotForm({ ...slotForm, label: e.target.value })}
                className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="rounded-xl bg-[#4F46E5] px-3 py-2 text-xs font-semibold text-white cursor-pointer dark:bg-[#6366F1]"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setSlotForm(null)}
                  className="text-xs text-slate-500 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] dark:border-slate-800/80 dark:bg-[#111827]/80 dark:backdrop-blur-md">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#C3D2EC] bg-[#E2EAF9] text-slate-700 dark:border-slate-700 dark:bg-[#090D16] dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Slot ID</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Ethiopian LT & Standard Window</th>
                  <th className="px-4 py-3 font-semibold">Label</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C3D2EC]/70 dark:divide-slate-800">
                {timeslots.map((ts) => (
                  <tr key={ts.id} className="hover:bg-[#E2EAF9]/60 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-mono text-slate-500 dark:text-slate-400">
                      {ts.id}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-900 dark:text-white">
                      {ts.date}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-200">
                      {formatEthiopianTime(ts.startTime, ts.endTime, lang)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{ts.label}</td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteTimeslot(ts.id)}
                        className="text-slate-500 hover:text-[#EF4444] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: ENROLLMENTS */}
      {activeTab === 'enrollments' && (
        <div className="mt-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search student ID, name, or course..."
                className="w-full rounded-xl border border-[#B8C7E8] bg-[#EFF4FD] py-2 pr-3 pl-9 text-xs dark:border-slate-700 dark:bg-[#111827]/80 dark:text-white"
              />
            </div>

            <button
              type="button"
              onClick={() => setCsvModal({ open: true, type: 'enrollments' })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#C3D2EC] bg-[#EFF4FD] px-3 py-2 text-xs font-medium text-slate-700 hover:bg-[#E2EAF9] cursor-pointer dark:border-slate-700 dark:bg-[#111827]/80 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Upload className="h-3.5 w-3.5" />
              Import Enrollments CSV
            </button>
          </div>

          <form
            onSubmit={submitEnrollmentForm}
            className="grid grid-cols-1 gap-3 rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-4 sm:grid-cols-4 dark:border-slate-800/80 dark:bg-[#111827]/80 dark:backdrop-blur-md"
          >
            <input
              required
              placeholder="Student ID (e.g. STU-2026-001)"
              value={enrollForm.studentNumber}
              onChange={(e) => setEnrollForm({ ...enrollForm, studentNumber: e.target.value })}
              className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs font-mono dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
            />
            <input
              placeholder="Student Full Name (if new)"
              value={enrollForm.studentName}
              onChange={(e) => setEnrollForm({ ...enrollForm, studentName: e.target.value })}
              className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
            />
            <select
              value={enrollForm.courseId}
              onChange={(e) => setEnrollForm({ ...enrollForm, courseId: e.target.value })}
              className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.title}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:opacity-95 cursor-pointer dark:from-[#6366F1] dark:to-[#0EA5E9]"
            >
              <Plus className="h-3.5 w-3.5" />
              Enroll Student
            </button>
          </form>

          <div className="overflow-x-auto rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] dark:border-slate-800/80 dark:bg-[#111827]/80 dark:backdrop-blur-md">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#C3D2EC] bg-[#E2EAF9] text-slate-700 dark:border-slate-700 dark:bg-[#090D16] dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Student ID</th>
                  <th className="px-4 py-3 font-semibold">Student Name</th>
                  <th className="px-4 py-3 font-semibold">Major</th>
                  <th className="px-4 py-3 font-semibold">Course</th>
                  <th className="px-4 py-3 text-right font-semibold">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C3D2EC]/70 dark:divide-slate-800">
                {filteredEnrollments.map((item) => (
                  <tr
                    key={`${item.studentId}-${item.courseId}`}
                    className="hover:bg-[#E2EAF9]/60 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-2 font-mono font-medium text-slate-900 dark:text-white">
                      {item.student!.studentNumber}
                    </td>
                    <td className="px-4 py-2 text-slate-700 dark:text-slate-200">
                      {item.student!.fullName}
                    </td>
                    <td className="px-4 py-2 text-slate-500 dark:text-slate-400">
                      {item.student!.major}
                    </td>
                    <td className="px-4 py-2">
                      <span className="font-mono font-semibold text-[#4F46E5] dark:text-[#6366F1]">
                        {item.course!.code}
                      </span>{' '}
                      <span className="text-slate-600 dark:text-slate-300">
                        · {item.course!.title}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => onRemoveEnrollment(item.studentId, item.courseId)}
                        className="text-slate-500 hover:text-[#EF4444] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="border-t border-[#C3D2EC] px-4 py-2.5 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
              Showing up to 120 matching records out of {enrollments.length} total enrollments.
            </div>
          </div>
        </div>
      )}

      {/* Manual Exam Edit Modal */}
      {editingExam && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Exam Assignment"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-6 shadow-2xl dark:border-slate-700/80 dark:bg-[#111827]/95 dark:backdrop-blur-md">
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Edit Exam Assignment
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {courseMap.get(editingExam.courseId)?.code} —{' '}
              {courseMap.get(editingExam.courseId)?.title} (
              {courseMap.get(editingExam.courseId)?.enrolledCount} students)
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Time Slot
                </label>
                <select
                  value={editSlotId}
                  onChange={(e) => setEditSlotId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
                >
                  {timeslots.map((slot) => (
                    <option key={slot.id} value={slot.id}>
                      {formatSlotDisplay(slot, lang)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Exam Room
                </label>
                <select
                  value={editRoomId}
                  onChange={(e) => setEditRoomId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
                >
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.capacity} seats)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingExam(null)}
                className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-[#D7E2F7] cursor-pointer dark:border-slate-700 dark:bg-transparent dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveEditModal}
                className="rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#2563EB] px-4 py-2 text-xs font-semibold text-white cursor-pointer dark:from-[#6366F1] dark:to-[#0EA5E9]"
              >
                Apply Assignment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Coordinator Approval Queue Drawer */}
      {showRequestsDrawer && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="User Requests Approval Queue"
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs"
        >
          <div className="flex h-full w-full max-w-xl flex-col border-l border-[#C3D2EC] bg-[#EFF4FD] shadow-2xl dark:border-slate-800 dark:bg-[#090D16]">
            {/* Drawer Header */}
            <div className="flex items-center justify-between gap-4 border-b border-[#C3D2EC] px-6 py-4 dark:border-slate-800">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                  User Requests & Slot Preferences
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {pendingPreferencesCount} pending · {approvedPreferencesCount} approved for next
                  solver run
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRequestsDrawer(false)}
                aria-label="Close requests drawer"
                className="rounded-xl p-1.5 text-slate-500 hover:bg-[#E2EAF9] hover:text-slate-800 cursor-pointer dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Filter Bar */}
            <div className="flex items-center justify-between gap-3 border-b border-[#C3D2EC] bg-[#E2EAF9] px-6 py-2.5 dark:border-slate-800 dark:bg-[#111827]/80">
              <div className="flex items-center gap-1 rounded-xl border border-[#B8C7E8] bg-[#D7E2F7] p-0.5 dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setRequestsFilter('ALL')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    requestsFilter === 'ALL'
                      ? 'bg-[#4F46E5] text-white shadow-xs dark:bg-[#1E293B] dark:text-[#38BDF8]'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  All ({preferences.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRequestsFilter('PENDING')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    requestsFilter === 'PENDING'
                      ? 'bg-[#4F46E5] text-white shadow-xs dark:bg-[#1E293B] dark:text-[#38BDF8]'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  Pending ({pendingPreferencesCount})
                </button>
              </div>

              {metrics && (
                <span className="font-mono text-xs text-slate-600 tabular-nums dark:text-slate-300">
                  Honored: {metrics.preferencesHonoredPct.toFixed(0)}%
                </span>
              )}
            </div>

            {/* Requests List */}
            <div className="flex-1 divide-y divide-[#C3D2EC]/70 overflow-y-auto px-6 py-4 dark:divide-slate-800">
              {visibleRequests.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  No preference requests in this view.
                </div>
              ) : (
                visibleRequests.map((pref) => (
                  <div key={pref.id} className="space-y-2.5 py-4 first:pt-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#4F46E5] dark:text-[#6366F1]">
                            {pref.courseCode}
                          </span>
                          <span className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                            {pref.courseTitle}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {pref.requesterName} ·{' '}
                          {pref.requesterRole === 'INSTRUCTOR' ? 'Instructor' : 'Student'} (
                          <span className="font-mono">{pref.requesterCode}</span>)
                        </p>
                      </div>

                      {/* Live Compatibility Indicator */}
                      {pref.compatible ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#10B981] whitespace-nowrap shrink-0">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Conflict-Free
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#F59E0B] whitespace-nowrap shrink-0">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Has Overlap
                        </span>
                      )}
                    </div>

                    <div className="rounded-xl border border-[#C3D2EC] bg-[#E2EAF9] p-3 text-xs dark:border-slate-800 dark:bg-[#111827]/80">
                      <p className="font-medium text-slate-800 dark:text-slate-200">
                        {lang === 'am' ? 'የተጠየቀው፡' : 'Requested:'}{' '}
                        {slotMap.get(pref.preferredTimeslotId)
                          ? formatSlotDisplay(slotMap.get(pref.preferredTimeslotId)!, lang)
                          : pref.timeslotLabel}
                        {pref.roomName ? ` · ${pref.roomName}` : ' · Best-Fit Room'}
                      </p>
                      <p className="mt-1 text-slate-600 dark:text-slate-300">“{pref.reason}”</p>
                      {!pref.compatible && pref.compatibilityHints.length > 0 && (
                        <ul className="mt-2 space-y-0.5 border-t border-[#C3D2EC] pt-2 text-[11px] text-amber-700 dark:border-slate-700 dark:text-amber-300">
                          {pref.compatibilityHints.map((hint, idx) => (
                            <li key={idx}>• {hint}</li>
                          ))}
                        </ul>
                      )}
                      {pref.resolutionNote && (
                        <p className="mt-2 border-t border-[#C3D2EC] pt-2 text-[11px] font-medium text-amber-700 dark:border-slate-700 dark:text-amber-300">
                          Solver Note: {pref.resolutionNote}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                        {pref.status === 'PENDING' && (
                          <Clock className="h-3.5 w-3.5 text-slate-400" />
                        )}
                        {pref.status === 'APPROVED' && (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
                        )}
                        {pref.status === 'CONFLICT_OVERRIDDEN' && (
                          <AlertTriangle className="h-3.5 w-3.5 text-[#F59E0B]" />
                        )}
                        {pref.status === 'REJECTED' && (
                          <X className="h-3.5 w-3.5 text-[#EF4444]" />
                        )}
                        {translatePreferenceStatus(pref.status, lang)}
                      </span>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={updatingPrefId === pref.id || pref.status === 'APPROVED'}
                          onClick={() => handlePreferenceAction(pref.id, 'APPROVED')}
                          className="inline-flex items-center gap-1 rounded-xl bg-[#10B981] px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-40 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={updatingPrefId === pref.id || pref.status === 'REJECTED'}
                          onClick={() => handlePreferenceAction(pref.id, 'REJECTED')}
                          className="inline-flex items-center gap-1 rounded-xl border border-rose-300 px-2.5 py-1 text-xs font-semibold text-[#EF4444] hover:bg-rose-50 disabled:opacity-40 cursor-pointer dark:border-rose-800 dark:hover:bg-rose-950/40"
                        >
                          <X className="h-3.5 w-3.5" />
                          Reject
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Drawer Footer CTA */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#C3D2EC] bg-[#E2EAF9] px-4 py-4 sm:px-6 dark:border-slate-800 dark:bg-[#111827]/80">
              <button
                type="button"
                onClick={() => setShowRequestsDrawer(false)}
                className="rounded-xl border border-[#B8C7E8] bg-[#EFF4FD] px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-[#D7E2F7] cursor-pointer dark:border-slate-700 dark:bg-transparent dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Close
              </button>
              <button
                type="button"
                disabled={isSolving}
                onClick={async () => {
                  await onSolve(false);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60 cursor-pointer dark:from-[#6366F1] dark:to-[#0EA5E9]"
              >
                <Play className="h-3.5 w-3.5" />
                {isSolving
                  ? 'Re-Running Solver...'
                  : 'Re-Run Solver with Approved Preferences'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CSV Bulk Import Modal */}
      <CsvImportModal
        open={csvModal.open}
        initialType={csvModal.type}
        onClose={() => setCsvModal((prev) => ({ ...prev, open: false }))}
        onImport={onBulkImport}
      />

      {/* Emergency Outage & Minimal-Disruption Repair Modal */}
      <EmergencyRepairModal
        open={showRepairModal}
        rooms={rooms}
        timeslots={timeslots}
        courses={courses}
        schedule={schedule}
        lastReport={lastRepairReport}
        lang={lang}
        isRepairing={isRepairing}
        onClose={() => setShowRepairModal(false)}
        onRunRepair={onEmergencyRepair}
      />
    </div>
  );
}
