import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Printer,
  Search,
  Send,
  XCircle,
} from 'lucide-react';
import type {
  Course,
  Enrollment,
  ExamPreferenceView,
  Invigilator,
  Language,
  PreferenceRole,
  Room,
  ScheduledExam,
  Student,
  TimeSlot,
} from '../types/examflow';
import {
  downloadScheduleCsv,
  downloadScheduleIcs,
  resolveScheduleRows,
} from '../utils/exports';
import {
  formatSlotDisplay,
  translatePreferenceStatus,
  translateRoomType,
  UI_TEXT,
} from '../utils/i18n';
import type { ToastKind } from './ToastContainer';

export interface NewPreferencePayload {
  requesterName: string;
  requesterRole: PreferenceRole;
  requesterCode: string;
  courseId: string;
  preferredTimeslotId: string;
  preferredRoomId: string | null;
  reason: string;
}

export type PortalLookupMode = 'student' | 'instructor' | 'custom';

interface StudentPortalViewProps {
  courses: Course[];
  rooms: Room[];
  timeslots: TimeSlot[];
  students: Student[];
  enrollments: Enrollment[];
  invigilators: Invigilator[];
  schedule: ScheduledExam[];
  preferences: ExamPreferenceView[];
  lang: Language;
  initialStudentQuery?: string;
  initialLookupMode?: PortalLookupMode;
  onNotify?: (kind: ToastKind, title: string, description?: string) => void;
  onSubmitPreference: (
    payload: NewPreferencePayload,
  ) => Promise<{ preference: ExamPreferenceView; preCheck: { compatible: boolean; hints: string[] } }>;
}

function normalizeStudentLookup(query: string): string {
  const q = query.trim().toLowerCase();
  const shortMatch = q.match(/^stu-?(\d{1,3})$/i);
  if (shortMatch) {
    return `stu-2026-${shortMatch[1].padStart(3, '0')}`;
  }
  return q;
}

export function StudentPortalView({
  courses,
  rooms,
  timeslots,
  students,
  enrollments,
  invigilators,
  schedule,
  preferences,
  lang,
  initialStudentQuery,
  initialLookupMode,
  onNotify,
  onSubmitPreference,
}: StudentPortalViewProps) {
  const [mode, setMode] = useState<PortalLookupMode>(initialLookupMode ?? 'student');
  const [studentQuery, setStudentQuery] = useState(
    initialStudentQuery || students[0]?.studentNumber || 'STU-2026-001',
  );
  const [selectedInstructor, setSelectedInstructor] = useState('');
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([
    courses[0]?.id || '',
    courses[1]?.id || '',
  ]);

  useEffect(() => {
    if (initialStudentQuery) {
      setStudentQuery(initialStudentQuery);
    }
  }, [initialStudentQuery]);

  useEffect(() => {
    if (initialLookupMode) {
      setMode(initialLookupMode);
    }
  }, [initialLookupMode]);

  // Preference Request Form State
  const [reqRole, setReqRole] = useState<PreferenceRole>('INSTRUCTOR');
  const [reqName, setReqName] = useState('');
  const [reqCode, setReqCode] = useState('');
  const [reqCourseId, setReqCourseId] = useState(courses[0]?.id || '');
  const [reqSlotId, setReqSlotId] = useState(timeslots[0]?.id || '');
  const [reqRoomId, setReqRoomId] = useState('');
  const [reqReason, setReqReason] = useState('');
  const [submittingPref, setSubmittingPref] = useState(false);
  const [submitFeedback, setSubmitFeedback] = useState<{
    kind: 'success' | 'warning' | 'error';
    title: string;
    hints: string[];
  } | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const t = UI_TEXT[lang];
  const slotMap = useMemo(() => new Map(timeslots.map((s) => [s.id, s])), [timeslots]);

  const instructors = useMemo(
    () => Array.from(new Set(courses.map((c) => c.instructor))).sort(),
    [courses],
  );

  const activeInstructor = selectedInstructor || instructors[0] || '';

  const matchedStudent = useMemo(() => {
    const raw = studentQuery.trim().toLowerCase();
    if (!raw) return null;
    const normalized = normalizeStudentLookup(raw);
    return (
      students.find(
        (s) =>
          s.studentNumber.toLowerCase() === raw ||
          s.studentNumber.toLowerCase() === normalized ||
          s.id.toLowerCase() === raw ||
          s.fullName.toLowerCase().includes(raw),
      ) ?? null
    );
  }, [students, studentQuery]);

  const matchingSuggestions = useMemo(() => {
    const raw = studentQuery.trim().toLowerCase();
    if (!raw) return students.slice(0, 8);
    const normalized = normalizeStudentLookup(raw);
    return students
      .filter(
        (s) =>
          s.studentNumber.toLowerCase().includes(raw) ||
          s.studentNumber.toLowerCase().includes(normalized) ||
          s.fullName.toLowerCase().includes(raw) ||
          s.major.toLowerCase().includes(raw),
      )
      .slice(0, 8);
  }, [students, studentQuery]);

  const targetCourseIds = useMemo(() => {
    if (mode === 'student') {
      if (!matchedStudent) return new Set<string>();
      return new Set(
        enrollments.filter((e) => e.studentId === matchedStudent.id).map((e) => e.courseId),
      );
    }
    if (mode === 'instructor') {
      return new Set(courses.filter((c) => c.instructor === activeInstructor).map((c) => c.id));
    }
    return new Set(selectedCourseIds);
  }, [mode, matchedStudent, enrollments, courses, activeInstructor, selectedCourseIds]);

  const personalSchedule = useMemo(
    () => schedule.filter((s) => targetCourseIds.has(s.courseId)),
    [schedule, targetCourseIds],
  );

  const personalRows = useMemo(
    () =>
      resolveScheduleRows(personalSchedule, courses, rooms, timeslots, {
        studentId: mode === 'student' ? matchedStudent?.id : undefined,
        invigilators,
        lang,
      }),
    [personalSchedule, courses, rooms, timeslots, mode, matchedStudent, invigilators, lang],
  );

  const personalConflictCount = useMemo(() => {
    const seen = new Set<string>();
    let clashes = 0;
    for (const r of personalRows) {
      const key = `${r.date}::${r.startTime}`;
      if (seen.has(key)) clashes++;
      seen.add(key);
    }
    return clashes;
  }, [personalRows]);

  const toggleCourse = (cid: string) => {
    setSelectedCourseIds((prev) =>
      prev.includes(cid) ? prev.filter((id) => id !== cid) : [...prev, cid],
    );
  };

  const titleLabel =
    mode === 'student'
      ? matchedStudent
        ? `${matchedStudent.fullName} (${matchedStudent.studentNumber})`
        : lang === 'am'
          ? 'የተማሪ የፈተና ሰንጠረዥ'
          : 'Student Exam Timetable'
      : mode === 'instructor'
        ? `${lang === 'am' ? 'መምህር' : 'Instructor'}: ${activeInstructor}`
        : lang === 'am'
          ? 'የተመረጡ ኮርሶች'
          : 'Custom Course Selection';

  const handlePreferenceSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!reqName.trim() || !reqCode.trim() || !reqCourseId || !reqSlotId || !reqReason.trim()) {
      return;
    }
    setSubmittingPref(true);
    setSubmitFeedback(null);
    try {
      const res = await onSubmitPreference({
        requesterName: reqName.trim(),
        requesterRole: reqRole,
        requesterCode: reqCode.trim(),
        courseId: reqCourseId,
        preferredTimeslotId: reqSlotId,
        preferredRoomId: reqRoomId || null,
        reason: reqReason.trim(),
      });

      if (res.preCheck.compatible) {
        setSubmitFeedback({
          kind: 'success',
          title:
            lang === 'am'
              ? `ጥያቄ #${res.preference.id} ቀርቧል — ምንም የቅርብ ግጭት አልተገኘም።`
              : `Request #${res.preference.id} submitted — no immediate conflicts detected.`,
          hints: [],
        });
      } else {
        setSubmitFeedback({
          kind: 'warning',
          title:
            lang === 'am'
              ? `ጥያቄ #${res.preference.id} ከማስታወሻ ጋር ለአስተባባሪ ቀርቧል፡`
              : `Request #${res.preference.id} submitted with compatibility notes for the coordinator:`,
          hints: res.preCheck.hints,
        });
      }
      setReqReason('');
    } catch (err) {
      setSubmitFeedback({
        kind: 'error',
        title: err instanceof Error ? err.message : 'Unable to submit request.',
        hints: [],
      });
    } finally {
      setSubmittingPref(false);
    }
  };

  const filteredPreferences = useMemo(() => {
    if (statusFilter === 'ALL') return preferences;
    return preferences.filter((p) => p.status === statusFilter);
  }, [preferences, statusFilter]);

  const prefillFromCurrentUser = () => {
    if (mode === 'student' && matchedStudent) {
      setReqRole('STUDENT');
      setReqName(matchedStudent.fullName);
      setReqCode(matchedStudent.studentNumber);
    } else if (mode === 'instructor') {
      setReqRole('INSTRUCTOR');
      setReqName(activeInstructor);
      setReqCode('INST-FACULTY');
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-3 py-5 sm:px-6 sm:py-6 lg:px-8">
      {/* Header */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4 border-b border-[#B8C7E8] pb-4 dark:border-slate-800">
        <div className="min-w-0">
          <h1 className="font-display text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
            {t.portalTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.portalSubtitle}
          </p>
        </div>

        <div className="flex w-full max-w-full items-center overflow-x-auto rounded-xl border border-[#B8C7E8] bg-[#D7E2F7] p-1 sm:w-auto dark:border-slate-700/80 dark:bg-slate-800/80">
          {(
            [
              ['student', lang === 'am' ? 'በተማሪ መለያ ፈልግ' : 'Student ID Lookup'],
              ['instructor', lang === 'am' ? 'የመምህር እይታ' : 'Instructor View'],
              ['custom', lang === 'am' ? 'ኮርሶችን ምረጥ' : 'Select Courses'],
            ] as Array<[PortalLookupMode, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                mode === id
                  ? 'bg-[#4F46E5] text-white shadow-xs dark:bg-[#1E293B] dark:text-[#38BDF8]'
                  : 'text-slate-700 hover:text-slate-950 dark:text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Lookup Controls */}
      <div className="no-print surface-elevated mt-6 rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-5 dark:border-slate-800/80 dark:bg-[#111827]/80 dark:backdrop-blur-md">
        {mode === 'student' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative w-full max-w-md">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-500" />
                <input
                  type="text"
                  value={studentQuery}
                  onChange={(e) => setStudentQuery(e.target.value)}
                  placeholder={t.portalLookupPlaceholder}
                  className="w-full rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] py-2 pr-3 pl-9 font-mono text-xs text-slate-900 focus:border-[#4F46E5] focus:outline-none dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
                />
              </div>

              <span className="text-xs text-slate-600 dark:text-slate-400">
                {lang === 'am' ? 'ምሳሌዎች፡' : 'Quick samples:'}
              </span>
              {['STU-2026-001', 'STU-2026-014', 'STU-2026-085', 'STU-2026-210'].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setStudentQuery(sample)}
                  className={`rounded-lg border px-2.5 py-1 font-mono text-xs cursor-pointer transition-colors ${
                    matchedStudent?.studentNumber === sample || studentQuery.toUpperCase() === sample
                      ? 'border-[#4F46E5] bg-indigo-100/80 text-[#4F46E5] dark:border-[#38BDF8] dark:bg-sky-950/40 dark:text-[#38BDF8]'
                      : 'border-[#B8C7E8] bg-[#E2EAF9] text-slate-700 hover:bg-[#D7E2F7] dark:border-slate-700 dark:bg-transparent dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {sample}
                </button>
              ))}
            </div>

            {!matchedStudent && matchingSuggestions.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {matchingSuggestions.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setStudentQuery(s.studentNumber)}
                    className="rounded-lg border border-[#B8C7E8] bg-[#E2EAF9] px-2.5 py-1 text-xs text-slate-700 hover:bg-[#D7E2F7] cursor-pointer dark:border-slate-700 dark:bg-transparent dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <span className="font-mono font-semibold">{s.studentNumber}</span> · {s.fullName}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {mode === 'instructor' && (
          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor="inst-select"
              className="text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {lang === 'am' ? 'መምህር ይምረጡ፡' : 'Select Faculty Instructor:'}
            </label>
            <select
              id="inst-select"
              value={activeInstructor}
              onChange={(e) => setSelectedInstructor(e.target.value)}
              className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
            >
              {instructors.map((inst) => (
                <option key={inst} value={inst}>
                  {inst}
                </option>
              ))}
            </select>
          </div>
        )}

        {mode === 'custom' && (
          <div>
            <p className="mb-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              {lang === 'am'
                ? `የግል ሰንጠረዥ ለመፍጠር ኮርሶችን ይምረጡ (${selectedCourseIds.length} ተመርጧል)፡`
                : `Select courses to assemble a custom exam timetable (${selectedCourseIds.length} selected):`}
            </p>
            <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
              {courses.map((c) => {
                const selected = selectedCourseIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleCourse(c.id)}
                    className={`rounded-lg border px-2.5 py-1 font-mono text-xs cursor-pointer transition-colors ${
                      selected
                        ? 'border-[#4F46E5] bg-[#4F46E5] text-white dark:border-[#6366F1] dark:bg-[#6366F1]'
                        : 'border-[#B8C7E8] bg-[#E2EAF9] text-slate-700 hover:bg-[#D7E2F7] dark:border-slate-700 dark:bg-[#090D16] dark:text-slate-300'
                    }`}
                  >
                    {c.code}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Printable Official Examination Slip & Export Bar */}
      <div className="print-only-card surface-elevated mt-6 overflow-hidden rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] dark:border-slate-800/80 dark:bg-[#111827]/80 dark:backdrop-blur-md">
        <div className="h-1 w-full bg-gradient-to-r from-[#4F46E5] via-[#0EA5E9] to-[#10B981]" />
        <div className="p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#C3D2EC] pb-4 dark:border-slate-800">
            <div>
              <p className="text-xs font-semibold text-[#4F46E5] dark:text-[#38BDF8]">
                {t.portalSlipHeading} · {t.portalSlipTerm}
              </p>
              <h2 className="font-display mt-1 text-xl font-bold text-slate-900 dark:text-white">
                {titleLabel}
              </h2>
              {mode === 'student' && matchedStudent && (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {t.portalMajorLabel}: {matchedStudent.major} ·{' '}
                  {lang === 'am' ? `ዓመት ${matchedStudent.yearLevel}` : `Year ${matchedStudent.yearLevel}`}{' '}
                  · <span className="font-mono tabular-nums">{personalRows.length}</span> {t.portalTotalExamsLabel}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {personalConflictCount === 0 && personalRows.length > 0 && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#10B981] whitespace-nowrap shrink-0">
                  <CheckCircle2 className="h-4 w-4" />
                  {t.solvedStatus}
                </span>
              )}

              <div className="no-print flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={personalRows.length === 0}
                  onClick={() => {
                    downloadScheduleCsv('examflow-personal-timetable.csv', personalRows);
                    onNotify?.(
                      'success',
                      lang === 'am' ? 'CSV ወርዷል' : 'Personal CSV exported',
                      `${personalRows.length} exam rows saved.`,
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-[#D7E2F7] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer dark:border-slate-700 dark:bg-transparent dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t.portalDownloadCsv}
                </button>
                <button
                  type="button"
                  disabled={personalRows.length === 0}
                  onClick={() => {
                    downloadScheduleIcs(
                      'examflow-personal-timetable.ics',
                      titleLabel,
                      personalRows,
                    );
                    onNotify?.(
                      'success',
                      lang === 'am' ? 'የካላንደር ፋይል (.ics) ወርዷል' : 'Calendar (.ics) exported',
                      `${personalRows.length} exam sessions added to ICS file.`,
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-[#D7E2F7] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer dark:border-slate-700 dark:bg-transparent dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Calendar className="h-3.5 w-3.5" />
                  {t.portalDownloadIcs}
                </button>
                <button
                  type="button"
                  disabled={personalRows.length === 0}
                  onClick={() => {
                    onNotify?.(
                      'info',
                      lang === 'am' ? 'የPDF ማተሚያ ተከፍቷል' : 'Preparing printable PDF exam slip',
                      titleLabel,
                    );
                    window.print();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer dark:from-[#6366F1] dark:to-[#0EA5E9]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  {t.portalPrintSlip}
                </button>
              </div>
            </div>
          </div>

          {personalRows.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              {lang === 'am'
                ? 'ለዚህ መለያ የተመደቡ ፈተናዎች አልተገኙም። እንደ STU-2026-001 ያለ ትክክለኛ መለያ ይሞክሩ።'
                : 'No scheduled exams match this lookup. Try selecting a valid Student ID such as '}
              {lang !== 'am' && <span className="font-mono font-semibold">STU-2026-001</span>}
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-xl border border-[#C3D2EC]/80 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#C3D2EC] bg-[#E2EAF9] text-slate-700 dark:border-slate-700 dark:bg-[#090D16] dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3 font-semibold">{t.portalColDateSession}</th>
                    <th className="px-4 py-3 font-semibold">{t.portalColCourse}</th>
                    <th className="px-4 py-3 font-semibold">{t.portalColCampusRoom}</th>
                    <th className="px-4 py-3 font-semibold">{t.portalColSeat}</th>
                    <th className="px-4 py-3 font-semibold">{t.portalColProctor}</th>
                    <th className="px-4 py-3 text-right font-semibold">{t.portalColStatus}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#C3D2EC]/70 dark:divide-slate-800">
                  {personalRows.map((row, idx) => (
                    <tr key={`${row.courseCode}-${idx}`} className="transition-colors hover:bg-[#E2EAF9]/60 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-3">
                        <div className="font-mono font-semibold text-slate-900 tabular-nums dark:text-white">
                          {row.date}
                        </div>
                        <div className="mt-0.5 text-[11px] font-medium text-[#4F46E5] dark:text-[#38BDF8]">
                          {row.ethiopianTimeLabel}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div>
                          <span className="font-mono font-bold text-[#4F46E5] dark:text-[#6366F1]">
                            {row.courseCode}
                          </span>{' '}
                          <span className="font-medium text-slate-900 dark:text-white">
                            {row.courseTitle}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {lang === 'am' ? 'መምህር፡' : 'Instructor:'} {row.instructor}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-800 dark:text-slate-200">
                        <div className="font-medium">
                          {row.roomName} · {row.building}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-medium text-slate-600 dark:text-slate-300">
                            {row.campus}
                          </span>
                          <span>· {translateRoomType(row.roomType as Room['roomType'], lang)}</span>
                          {row.isGroundFloor && (
                            <span className="font-medium text-[#10B981]">
                              · {t.portalStatusGroundFloor}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {row.seatCode ? (
                          <div>
                            <span className="font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                              {row.seatCode}
                            </span>
                            {row.isSplit && (
                              <div className="mt-0.5 text-[10px] text-[#0284C7] dark:text-[#38BDF8]">
                                {lang === 'am' ? 'የተከፈለ ቡድን፡' : 'Split:'} {row.seatRangeLabel}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="font-mono text-slate-600 tabular-nums dark:text-slate-300">
                            {row.seatRangeLabel || `${row.enrolledCount}/${row.roomCapacity}`}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-200">
                        {row.invigilatorName || 'TBA'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {row.wasRepaired ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-600 whitespace-nowrap dark:text-amber-400">
                            {t.portalStatusRescheduled}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-semibold text-[#10B981] whitespace-nowrap">
                            {t.portalStatusScheduled}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Collaborative Exam Time Preference Submission & Status Tracker */}
      <div className="no-print mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Form Card */}
        <div className="surface-elevated rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-4 sm:p-6 lg:col-span-5 dark:border-slate-800/80 dark:bg-[#111827]/80 dark:backdrop-blur-md">
          <div className="flex items-start justify-between gap-2 border-b border-[#C3D2EC] pb-4 dark:border-slate-800">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                {t.portalRequestTitle}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {t.portalRequestSub}
              </p>
            </div>
            {(mode === 'student' || mode === 'instructor') && (
              <button
                type="button"
                onClick={prefillFromCurrentUser}
                className="text-xs font-medium text-[#4F46E5] hover:underline whitespace-nowrap shrink-0 cursor-pointer dark:text-[#38BDF8]"
              >
                {lang === 'am' ? 'መለያዬን ሙላ' : 'Use Current ID'}
              </button>
            )}
          </div>

          <form onSubmit={handlePreferenceSubmit} className="mt-4 space-y-3.5">
            <div className="flex items-center gap-1 rounded-xl border border-[#B8C7E8] bg-[#D7E2F7] p-1 dark:border-slate-700/80 dark:bg-slate-800/80">
              {(['INSTRUCTOR', 'STUDENT'] as PreferenceRole[]).map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => setReqRole(role)}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                    reqRole === role
                      ? 'bg-[#4F46E5] text-white shadow-xs dark:bg-[#1E293B] dark:text-[#38BDF8]'
                      : 'text-slate-700 hover:text-slate-950 dark:text-slate-300'
                  }`}
                >
                  {role === 'INSTRUCTOR'
                    ? lang === 'am'
                      ? 'መምህር'
                      : 'Instructor'
                    : lang === 'am'
                      ? 'ተማሪ'
                      : 'Student'}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {lang === 'am' ? 'ሙሉ ስም' : 'Full Name'}
                </label>
                <input
                  required
                  type="text"
                  value={reqName}
                  onChange={(e) => setReqName(e.target.value)}
                  placeholder={reqRole === 'INSTRUCTOR' ? 'Dr. Elena Rostova' : 'Abebe Tadesse'}
                  className="mt-1 w-full rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs text-slate-900 focus:border-[#4F46E5] focus:outline-none dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {reqRole === 'INSTRUCTOR'
                    ? lang === 'am'
                      ? 'የመምህር መለያ'
                      : 'Instructor ID'
                    : lang === 'am'
                      ? 'የተማሪ መለያ'
                      : 'Student ID'}
                </label>
                <input
                  required
                  type="text"
                  value={reqCode}
                  onChange={(e) => setReqCode(e.target.value)}
                  placeholder={reqRole === 'INSTRUCTOR' ? 'INST-CS-01' : 'STU-2026-001'}
                  className="mt-1 w-full rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 font-mono text-xs text-slate-900 focus:border-[#4F46E5] focus:outline-none dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.portalColCourse}
              </label>
              <select
                value={reqCourseId}
                onChange={(e) => setReqCourseId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.title} ({c.campus})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {lang === 'am' ? 'የሚመረጥ ቀን እና ሰዓት (LT)' : 'Preferred Date & Session (LT)'}
                </label>
                <select
                  value={reqSlotId}
                  onChange={(e) => setReqSlotId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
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
                  {lang === 'am' ? 'የሚመረጥ አዳራሽ (አማራጭ)' : 'Preferred Room (Optional)'}
                </label>
                <select
                  value={reqRoomId}
                  onChange={(e) => setReqRoomId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
                >
                  <option value="">{lang === 'am' ? 'ማንኛውም ተስማሚ አዳራሽ' : 'Any Best-Fit Hall'}</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} — {r.campus} ({r.capacity})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {lang === 'am' ? 'ምክንያት' : 'Reason / Justification'}
              </label>
              <textarea
                required
                rows={2}
                value={reqReason}
                onChange={(e) => setReqReason(e.target.value)}
                placeholder={
                  lang === 'am'
                    ? 'ምሳሌ፡ የላብ መሳሪያ ያስፈልጋል ወይም ተከታታይ ፈተናን ለማስቀረት'
                    : 'e.g. Lab equipment needed, or avoiding back-to-back major exams'
                }
                className="mt-1 w-full rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs text-slate-900 focus:border-[#4F46E5] focus:outline-none dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
              />
            </div>

            {submitFeedback && (
              <div
                className={`rounded-xl border p-3 text-xs ${
                  submitFeedback.kind === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : submitFeedback.kind === 'warning'
                      ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200'
                      : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
                }`}
              >
                <p className="font-semibold">{submitFeedback.title}</p>
                {submitFeedback.hints.length > 0 && (
                  <ul className="mt-1 space-y-0.5">
                    {submitFeedback.hints.map((h, i) => (
                      <li key={i}>• {h}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submittingPref}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white transition-all duration-150 hover:opacity-95 disabled:opacity-60 cursor-pointer dark:from-[#6366F1] dark:to-[#0EA5E9]"
            >
              <Send className="h-3.5 w-3.5" />
              {submittingPref
                ? lang === 'am'
                  ? 'በመላክ ላይ...'
                  : 'Submitting Preference...'
                : lang === 'am'
                  ? 'የምርጫ ጥያቄ አስገባ'
                  : 'Submit Preference Request'}
            </button>
          </form>
        </div>

        {/* Request Status Tracker */}
        <div className="surface-elevated rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-4 sm:p-6 lg:col-span-7 dark:border-slate-800/80 dark:bg-[#111827]/80 dark:backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#C3D2EC] pb-4 dark:border-slate-800">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                {t.portalTrackerTitle}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {lang === 'am'
                  ? 'የቀረቡ የፈተና ሰዓት ምርጫዎች ቀጥታ ሁኔታ።'
                  : 'Live status of submitted scheduling preferences across all courses.'}
              </p>
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter request status"
              className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
            >
              <option value="ALL">
                {lang === 'am' ? `ሁሉም ጥያቄዎች (${preferences.length})` : `All Requests (${preferences.length})`}
              </option>
              <option value="PENDING">{translatePreferenceStatus('PENDING', lang)}</option>
              <option value="APPROVED">{translatePreferenceStatus('APPROVED', lang)}</option>
              <option value="CONFLICT_OVERRIDDEN">
                {translatePreferenceStatus('CONFLICT_OVERRIDDEN', lang)}
              </option>
              <option value="REJECTED">{translatePreferenceStatus('REJECTED', lang)}</option>
            </select>
          </div>

          <div className="mt-4 max-h-[460px] divide-y divide-[#C3D2EC]/70 overflow-y-auto dark:divide-slate-800">
            {filteredPreferences.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                {lang === 'am' ? 'ምንም ጥያቄ አልተገኘም።' : 'No preference requests match this filter.'}
              </p>
            ) : (
              filteredPreferences.map((pref) => {
                const prefSlot = slotMap.get(pref.preferredTimeslotId);
                return (
                  <div key={pref.id} className="py-3.5 first:pt-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#4F46E5] dark:text-[#6366F1]">
                            {pref.courseCode}
                          </span>
                          <span className="text-xs font-semibold text-slate-900 dark:text-white">
                            {pref.courseTitle}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {pref.requesterName} ·{' '}
                          {pref.requesterRole === 'INSTRUCTOR'
                            ? lang === 'am'
                              ? 'መምህር'
                              : 'Instructor'
                            : lang === 'am'
                              ? 'ተማሪ'
                              : 'Student'}{' '}
                          (<span className="font-mono">{pref.requesterCode}</span>)
                        </p>
                      </div>

                      <PreferenceStatusIndicator status={pref.status} lang={lang} />
                    </div>

                    <p className="mt-2 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                      {lang === 'am' ? 'የተጠየቀው፡' : 'Requested:'}{' '}
                      {prefSlot ? formatSlotDisplay(prefSlot, lang) : pref.timeslotLabel}
                      {pref.roomName ? ` · ${pref.roomName}` : ''}
                    </p>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      “{pref.reason}”
                    </p>

                    {pref.resolutionNote && (
                      <p className="mt-1.5 text-xs font-medium text-[#D97706] dark:text-amber-300">
                        {lang === 'am' ? 'ማስታወሻ፡' : 'Note:'} {pref.resolutionNote}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function PreferenceStatusIndicator({
  status,
  lang,
}: {
  status: ExamPreferenceView['status'];
  lang: Language;
}) {
  const label = translatePreferenceStatus(status, lang);
  if (status === 'APPROVED') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#10B981]">
        <CheckCircle2 className="h-3.5 w-3.5" />
        {label}
      </span>
    );
  }
  if (status === 'CONFLICT_OVERRIDDEN') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#F59E0B]">
        <AlertTriangle className="h-3.5 w-3.5" />
        {label}
      </span>
    );
  }
  if (status === 'REJECTED') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#EF4444]">
        <XCircle className="h-3.5 w-3.5" />
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-300">
      <Clock className="h-3.5 w-3.5" />
      {label}
    </span>
  );
}
