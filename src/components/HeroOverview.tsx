import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  Play,
  Search,
  ShieldCheck,
} from 'lucide-react';
import campusExamHallImg from '../assets/images/campus_exam_hall_1797082659671.jpg';
import campusStudyAtriumImg from '../assets/images/campus_study_atrium_1797082662731.jpg';
import heroStudentsExamDarkImg from '../assets/images/hero_students_exam_dark_1797251191671.jpg';
import heroStudentsExamLightImg from '../assets/images/hero_students_exam_light_1797251189823.jpg';
import type {
  ConflictViolation,
  Course,
  Invigilator,
  Language,
  PortalSection,
  Room,
  ScheduledExam,
  SolverMetrics,
  Student,
  TimeSlot,
} from '../types/examflow';
import { resolveScheduleRows } from '../utils/exports';
import { formatCompactEthiopianRange, UI_TEXT } from '../utils/i18n';

interface HeroOverviewProps {
  courses: Course[];
  rooms: Room[];
  timeslots: TimeSlot[];
  students: Student[];
  invigilators: Invigilator[];
  schedule: ScheduledExam[];
  metrics: SolverMetrics | null;
  violations: ConflictViolation[];
  roomUtilizationPct: number;
  theme: 'light' | 'dark';
  lang: Language;
  isSolving: boolean;
  onRunSolver: () => void;
  onNavigate: (section: PortalSection) => void;
  onQuickStudentLookup: (studentQuery: string) => void;
}

export function HeroOverview({
  courses,
  rooms,
  timeslots,
  students,
  invigilators,
  schedule,
  metrics,
  violations,
  roomUtilizationPct,
  theme,
  lang,
  isSolving,
  onRunSolver,
  onNavigate,
  onQuickStudentLookup,
}: HeroOverviewProps) {
  const [quickId, setQuickId] = useState('STU-2026-001');
  const [hallImgFailed, setHallImgFailed] = useState(false);
  const [atriumImgFailed, setAtriumImgFailed] = useState(false);

  const t = UI_TEXT[lang];

  const resolvedRows = useMemo(
    () => resolveScheduleRows(schedule, courses, rooms, timeslots, { invigilators, lang }),
    [schedule, courses, rooms, timeslots, invigilators, lang],
  );
  const previewRows = resolvedRows.slice(0, 5);

  const conflictCount = violations.length;
  const solveTimeText = metrics ? `${metrics.solveTimeMs.toFixed(1)} ms` : '—';

  const accessibleHallsCount = useMemo(
    () => rooms.filter((r) => r.isGroundFloor).length,
    [rooms],
  );
  const labHallsCount = useMemo(
    () => rooms.filter((r) => r.roomType !== 'LECTURE_HALL').length,
    [rooms],
  );
  const campusCount = useMemo(
    () => new Set(rooms.map((r) => r.campus)).size,
    [rooms],
  );

  const dailyDistribution = useMemo(() => {
    const byDate = new Map<string, { date: string; exams: number; seats: number }>();
    for (const slot of timeslots) {
      if (!byDate.has(slot.date)) {
        byDate.set(slot.date, { date: slot.date, exams: 0, seats: 0 });
      }
    }
    for (const row of resolvedRows) {
      const entry = byDate.get(row.date);
      if (entry) {
        entry.exams += 1;
        entry.seats += row.enrolledCount;
      }
    }
    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [timeslots, resolvedRows]);

  const maxDailyExams = Math.max(1, ...dailyDistribution.map((d) => d.exams));

  const deptBreakdown = useMemo(() => {
    const counts = new Map<string, { dept: string; courses: number; seats: number }>();
    for (const c of courses) {
      const cur = counts.get(c.department) ?? { dept: c.department, courses: 0, seats: 0 };
      cur.courses += 1;
      cur.seats += c.enrolledCount;
      counts.set(c.department, cur);
    }
    return Array.from(counts.values())
      .sort((a, b) => b.seats - a.seats)
      .slice(0, 4);
  }, [courses]);

  const maxDeptSeats = Math.max(1, ...deptBreakdown.map((d) => d.seats));

  return (
    <div className="hero-canvas-glow relative overflow-hidden">
      {/* Home-Only Exam Hall Backdrop (Students Taking Exams, Smooth Fade into Canvas) */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 z-0 h-[560px] overflow-hidden sm:h-[620px] lg:h-[650px]"
        aria-hidden="true"
      >
        <img
          src={theme === 'dark' ? heroStudentsExamDarkImg : heroStudentsExamLightImg}
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover object-center opacity-45 transition-opacity duration-300 dark:opacity-50"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#DAE4F5]/30 via-[#DAE4F5]/45 to-[#DAE4F5] dark:from-[#090D16]/40 dark:via-[#090D16]/50 dark:to-[#090D16]" />
      </div>

      <div className="relative z-10 mx-auto max-w-[1440px] px-3 py-8 sm:px-6 lg:px-8 lg:py-12">
        {/* Split Hero Section */}
        <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12 lg:gap-10">
          {/* Left Column: Simple, Attractive Headline & Value Proposition */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="surface-elevated flex flex-col justify-between rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD]/92 p-6 backdrop-blur-md sm:p-8 lg:col-span-7 dark:border-slate-800/90 dark:bg-[#111827]/88"
          >
            <div>
              <p className="text-sm font-semibold tracking-tight text-[#4F46E5] dark:text-[#818CF8]">
                {t.heroKicker}
              </p>

              <h1 className="font-display mt-3 text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:text-[3.35rem] lg:leading-[1.08] [text-wrap:balance] dark:text-white">
                {t.heroTitlePrefix}{' '}
                <span className="bg-gradient-to-r from-[#4F46E5] via-[#2563EB] to-[#0EA5E9] bg-clip-text text-transparent dark:from-[#818CF8] dark:to-[#38BDF8]">
                  {t.heroTitleAccent}
                </span>
              </h1>

              <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-300">
                {t.heroBody}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => onNavigate('workspace')}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#2563EB] px-5 py-3 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:-translate-y-px hover:from-[#4338CA] hover:to-[#1D4ED8] hover:shadow-md whitespace-nowrap shrink-0 cursor-pointer dark:from-[#6366F1] dark:to-[#0EA5E9] dark:hover:opacity-95"
                >
                  {t.heroOpenWorkspace}
                  <ArrowRight className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('portal')}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-5 py-3 text-sm font-semibold text-slate-800 shadow-2xs transition-all duration-150 hover:-translate-y-px hover:border-indigo-300 hover:bg-[#D7E2F7] whitespace-nowrap shrink-0 cursor-pointer dark:border-slate-700/80 dark:bg-[#111827]/80 dark:text-slate-100 dark:backdrop-blur-md dark:hover:border-slate-600 dark:hover:bg-slate-800/80"
                >
                  <CalendarCheck2 className="h-4 w-4 text-[#0284C7] dark:text-[#38BDF8]" />
                  {t.heroCheckStudent}
                </button>
              </div>
            </div>

            {/* Clean Three-Column Guarantees */}
            <div className="mt-10 grid grid-cols-1 gap-6 border-t border-[#C3D2EC] pt-6 sm:grid-cols-3 dark:border-slate-800">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {lang === 'am' ? 'የተማሪ ግጭት የለም' : 'Zero Student Clashes'}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {lang === 'am'
                    ? 'ማንኛውም ተማሪ በአንድ ሰዓት ሁለት ፈተናዎች እንዳይኖሩት ዋስትና ይሰጣል።'
                    : 'Every student sits one exam at a time with smart back-to-back and campus travel spacing.'}
                </p>
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {lang === 'am' ? 'ክፍል ክፍፍል እና የመቀመጫ ቁጥር' : 'Overflow & Seat Interleaving'}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {lang === 'am'
                    ? 'ትላልቅ ኮርሶችን በተመሳሳይ ሰዓት በብዙ አዳራሾች ይከፍላል፤ የመቀመጫ ቁጥርም ይሰጣል።'
                    : 'Splits 320+ cohorts across parallel halls and assigns department-interleaved seat codes.'}
                </p>
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {lang === 'am' ? 'ፈጣን የአደጋ ጊዜ ጥገና' : 'Instant Outage Recovery'}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {lang === 'am'
                    ? 'አዳራሽ ወይም ህንጻ ሲዘጋ ያልተነኩ ፈተናዎችን ሳይነካ የተጎዱትን ብቻ ያስተካክላል።'
                    : 'Closes impacted rooms, wings, or slots while keeping unaffected exams locked in place.'}
                </p>
              </div>
            </div>
          </motion.div>

          {/* Right Column: Live Schedule Health Preview Card (Single Dominant Anchor) */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-5"
          >
            <div className="surface-elevated flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD]/92 backdrop-blur-md transition-transform duration-200 hover:-translate-y-0.5 dark:border-slate-800/90 dark:bg-[#111827]/88">
              <div className="h-1 w-full bg-gradient-to-r from-[#4F46E5] via-[#0EA5E9] to-[#10B981]" />

              <div className="flex flex-1 flex-col justify-between p-6">
                <div>
                  <div className="flex items-center justify-between gap-4 border-b border-[#C3D2EC] pb-4 dark:border-slate-800">
                    <div>
                      <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        {t.heroHealthTitle}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {campusCount} {lang === 'am' ? 'ካምፓሶች' : 'campuses'} · {timeslots.length}{' '}
                        {lang === 'am' ? 'የፈተና ክፍለ ጊዜያት' : 'Ethiopian LT sessions'}
                      </p>
                    </div>

                    {conflictCount === 0 ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#10B981] whitespace-nowrap shrink-0 dark:text-[#34D399]">
                        <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
                        {t.heroHealthyBadge}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#DC2626] whitespace-nowrap shrink-0 dark:text-rose-400">
                        <AlertTriangle className="h-4 w-4 text-[#EF4444]" />
                        {conflictCount} {t.heroAttentionBadge}
                      </span>
                    )}
                  </div>

                  {/* Clean 4-Metric Telemetry Strip */}
                  <div className="mt-5 grid grid-cols-2 gap-4 border-b border-[#C3D2EC] pb-5 sm:grid-cols-4 dark:border-slate-800">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t.heroSolveSpeedLabel}
                      </p>
                      <p className="font-mono mt-1 text-lg font-bold text-[#4F46E5] tabular-nums dark:text-[#818CF8]">
                        {solveTimeText}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t.heroUtilizationLabel}
                      </p>
                      <p className="font-mono mt-1 text-lg font-bold text-slate-900 tabular-nums dark:text-white">
                        {roomUtilizationPct.toFixed(1)}%
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t.heroFatigueLabel}
                      </p>
                      <p className="font-mono mt-1 text-lg font-bold text-[#0284C7] tabular-nums dark:text-[#38BDF8]">
                        {metrics ? metrics.backToBackStudentCount : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t.heroHonoredLabel}
                      </p>
                      <p className="font-mono mt-1 text-lg font-bold text-[#10B981] tabular-nums dark:text-[#34D399]">
                        {metrics ? `${metrics.preferencesHonoredPct.toFixed(0)}%` : '—'}
                      </p>
                    </div>
                  </div>

                  {/* Upcoming Assigned Sessions Preview */}
                  <div className="mt-5">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>{lang === 'am' ? 'የተመደቡ ፈተናዎች ቅድመ-እይታ' : 'Scheduled Session Preview'}</span>
                      <span>{lang === 'am' ? 'የአዳራሽ መሙላት' : 'Hall Fill'}</span>
                    </div>
                    <div className="mt-2.5 divide-y divide-[#C3D2EC]/70 dark:divide-slate-800/80">
                      {previewRows.map((row) => {
                        const fillPct = Math.min(
                          100,
                          Math.round((row.enrolledCount / Math.max(1, row.roomCapacity)) * 100),
                        );
                        return (
                          <div
                            key={row.courseCode}
                            className="flex items-center justify-between gap-3 py-2.5 text-sm transition-colors hover:bg-[#E2EAF9]/70 dark:hover:bg-slate-800/30"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-bold text-[#4F46E5] dark:text-[#38BDF8]">
                                  {row.courseCode}
                                </span>
                                <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                                  {row.courseTitle}
                                </span>
                              </div>
                              <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                                {row.date} · {formatCompactEthiopianRange(row.startTime, row.endTime)} ·{' '}
                                {row.roomName}
                              </p>
                            </div>
                            <div className="flex flex-col items-end gap-1 shrink-0">
                              <span className="font-mono text-xs font-medium text-slate-700 tabular-nums dark:text-slate-300">
                                {row.enrolledCount}/{row.roomCapacity}
                              </span>
                              <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[#D1DDF4] dark:bg-slate-800">
                                <div
                                  className="h-full rounded-full bg-gradient-to-r from-[#4F46E5] to-[#10B981]"
                                  style={{ width: `${fillPct}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between gap-3 border-t border-[#C3D2EC] pt-4 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={onRunSolver}
                    disabled={isSolving}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-all duration-150 hover:from-[#4338CA] hover:to-[#1D4ED8] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer dark:from-[#6366F1] dark:to-[#0EA5E9]"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {isSolving ? t.wsRunningSolver : t.wsRunSolver}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('benchmarks')}
                    className="text-xs font-semibold text-slate-600 transition-colors hover:text-[#4F46E5] whitespace-nowrap shrink-0 cursor-pointer dark:text-slate-300 dark:hover:text-[#38BDF8]"
                  >
                    {lang === 'am' ? 'የፍጥነት ንጽጽር ይመልከቱ' : 'Compare Benchmarks'}
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </div>

        {/* Campus Operations Visual Showcase */}
        <div className="mt-10 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
          <div className="surface-elevated group relative overflow-hidden rounded-2xl border border-[#C3D2EC] bg-slate-900 transition-transform duration-200 hover:-translate-y-0.5 lg:col-span-7 dark:border-slate-800">
            <div className="relative aspect-[16/9] w-full overflow-hidden lg:h-full lg:min-h-[300px]">
              {!hallImgFailed ? (
                <img
                  src={campusExamHallImg}
                  alt="University tiered examination auditorium with sunlit oak seating desks"
                  referrerPolicy="no-referrer"
                  onError={() => setHallImgFailed(true)}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-800 via-indigo-950 to-slate-900">
                  <Building2 className="h-12 w-12 text-indigo-300/60" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-6 text-white">
                <p className="text-xs font-semibold text-sky-300">
                  {campusCount} {lang === 'am' ? 'ካምፓሶች' : 'University Campuses'} · {rooms.length}{' '}
                  {lang === 'am' ? 'የተረጋገጡ አዳራሾች' : 'Verified Venues'}
                </p>
                <h3 className="font-display mt-1 text-xl font-bold tracking-tight">
                  {lang === 'am'
                    ? 'የብዙ ካምፓስ ቅንጅት እና የምድር ወለል ተደራሽነት'
                    : 'Multi-Campus Venues, Labs & Accessible Halls'}
                </h3>
                <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-slate-200">
                  {lang === 'am'
                    ? `${accessibleHallsCount} የምድር ወለል አዳራሾች እና ${labHallsCount} ልዩ ላቦች ከተመጣጣኝ ፈታኞች ጋር በራሱ ይመደባሉ።`
                    : `${accessibleHallsCount} ground-floor accessible halls and ${labHallsCount} specialized labs & studios, matched to campus travel rules and balanced proctor shifts.`}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('workspace')}
                  className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-white underline-offset-4 hover:underline cursor-pointer"
                >
                  {t.heroOpenWorkspace}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          <div className="surface-elevated group relative overflow-hidden rounded-2xl border border-[#C3D2EC] bg-slate-900 transition-transform duration-200 hover:-translate-y-0.5 lg:col-span-5 dark:border-slate-800">
            <div className="relative aspect-[4/3] w-full overflow-hidden lg:h-full lg:min-h-[300px]">
              {!atriumImgFailed ? (
                <img
                  src={campusStudyAtriumImg}
                  alt="University engineering commons atrium with sunlit study desks"
                  referrerPolicy="no-referrer"
                  onError={() => setAtriumImgFailed(true)}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-800 via-sky-950 to-slate-900">
                  <CalendarCheck2 className="h-12 w-12 text-sky-300/60" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-6 text-white">
                <p className="text-xs font-semibold text-emerald-300">
                  {lang === 'am'
                    ? `የተማሪ እና መምህር መግቢያ · ${students.length} መዝገቦች`
                    : `Student & Faculty Portal · ${students.length} Active Records`}
                </p>
                <h3 className="font-display mt-1 text-xl font-bold tracking-tight">
                  {lang === 'am'
                    ? 'የግል የፈተና ካርድ፣ የመቀመጫ ቁጥር እና የሰዓት ጥያቄ'
                    : 'Personal Exam Slips, Seat Numbers & Requests'}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
                  {lang === 'am'
                    ? 'እያንዳንዱ ተማሪ ካምፓሱን፣ ህንጻውን፣ አዳራሹን እና የመቀመጫ ቁጥሩን በኢትዮጵያ ሰዓት ያገኛል።'
                    : 'Each student sees their exact campus, building, hall, anti-cheat seat code, and Ethiopian Local Time window.'}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('portal')}
                  className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-white underline-offset-4 hover:underline cursor-pointer"
                >
                  {t.heroCheckStudent}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Asymmetric Bento Showcase (7 / 5 split) */}
        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Panel: Exam Week Load & Department Distribution */}
          <div className="surface-elevated flex flex-col justify-between rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-6 lg:col-span-7 dark:border-slate-800/90 dark:bg-[#111827]/80 dark:backdrop-blur-md">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-[#4F46E5] dark:text-[#38BDF8]">
                    {lang === 'am' ? '01. የተመጣጠነ የፈተና ሳምንት' : '01. Balanced Examination Load'}
                  </p>
                  <h3 className="font-display mt-1 text-xl font-semibold text-slate-900 dark:text-white">
                    {lang === 'am'
                      ? 'የሳምንቱ የፈተና ስርጭት እና አዳራሽ አጠቃቀም'
                      : 'Exam Week Distribution & Capacity Fit'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('workspace')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4F46E5] hover:underline cursor-pointer dark:text-[#38BDF8]"
                >
                  {lang === 'am' ? 'ሰንጠረዡን ክፈት' : 'Open Timetable Grid'}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {lang === 'am'
                  ? `ፈተናዎች በ${dailyDistribution.length} የፈተና ቀናት ውስጥ የአዳራሽ አቅምን እና የተማሪ እረፍትን ጠብቀው በእኩል ተሰራጭተዋል።`
                  : `Exams are spread evenly across ${dailyDistribution.length} examination days while respecting hall capacities, wellness spacing, and overlapping enrollments.`}
              </p>

              {/* Daily Bar Distribution */}
              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {dailyDistribution.map((day) => {
                  const heightPct = Math.max(18, Math.round((day.exams / maxDailyExams) * 100));
                  return (
                    <div
                      key={day.date}
                      className="flex flex-col justify-end rounded-xl border border-[#C3D2EC] bg-[#E2EAF9] p-3 transition-colors hover:border-indigo-400 dark:border-slate-800 dark:bg-[#090D16]/75 dark:hover:border-sky-500/40"
                    >
                      <div className="flex h-20 items-end">
                        <div
                          className="w-full rounded-sm bg-gradient-to-t from-[#4F46E5] to-[#0EA5E9] transition-all dark:from-[#6366F1] dark:to-[#38BDF8]"
                          style={{ height: `${heightPct}%` }}
                        />
                      </div>
                      <p className="font-mono mt-2.5 text-xs font-semibold text-slate-900 tabular-nums dark:text-white">
                        {day.exams} {lang === 'am' ? 'ፈተና' : 'exams'}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        {day.date.slice(5)}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Top Departments Strip */}
            <div className="mt-6 grid grid-cols-1 gap-3 border-t border-[#C3D2EC] pt-5 sm:grid-cols-2 dark:border-slate-800">
              {deptBreakdown.map((d) => (
                <div key={d.dept} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200">{d.dept}</span>
                    <span className="font-mono text-slate-600 tabular-nums dark:text-slate-400">
                      {d.courses} {lang === 'am' ? 'ኮርስ' : 'courses'} · {d.seats}{' '}
                      {lang === 'am' ? 'መቀመጫ' : 'seats'}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#D1DDF4] dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-[#0EA5E9] dark:bg-[#38BDF8]"
                      style={{ width: `${Math.round((d.seats / maxDeptSeats) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Stack: Conflict Graph Spotlight + Quick Student Lookup */}
          <div className="flex flex-col justify-between gap-6 lg:col-span-5">
            <div className="surface-elevated rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-6 transition-transform duration-200 hover:-translate-y-0.5 dark:border-slate-800/90 dark:bg-[#111827]/80 dark:backdrop-blur-md">
              <p className="text-xs font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                {lang === 'am' ? '02. የግጭት ግራፍ እና ማትሪክስ' : '02. Graph Coloring & Matrix'}
              </p>
              <h3 className="font-display mt-1 text-lg font-semibold text-slate-900 dark:text-white">
                {lang === 'am' ? 'የተማሪዎች የጋራ ኮርስ ግጭትን ይመልከቱ' : 'Explore Student Conflict Edges'}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {lang === 'am'
                  ? 'የጋራ ተማሪዎችን ግንኙነት በግራፍ እና በ2D ማትሪክስ ይመልከቱ፤ እንዲሁም የመፍቻውን ፍጥነት ያነጻጽሩ።'
                  : 'Visualize shared student enrollments as weighted edges in the interactive Conflict Graph and 2D Conflict Matrix heatmap.'}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onNavigate('graph')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4F46E5] hover:underline cursor-pointer dark:text-[#38BDF8]"
                >
                  {lang === 'am' ? 'ግራፉን ክፈት' : 'Open Conflict Graph'}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('benchmarks')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-[#4F46E5] cursor-pointer dark:text-slate-300 dark:hover:text-[#38BDF8]"
                >
                  {lang === 'am' ? 'አፈጻጸምን ይመልከቱ' : 'View Scalability Benchmarks'}
                </button>
              </div>
            </div>

            <div className="surface-elevated rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-6 transition-transform duration-200 hover:-translate-y-0.5 dark:border-slate-800/90 dark:bg-[#111827]/80 dark:backdrop-blur-md">
              <p className="text-xs font-semibold text-[#10B981] dark:text-[#34D399]">
                {lang === 'am' ? '03. ፈጣን የተማሪ ፍለጋ' : '03. Instant Student Lookup'}
              </p>
              <h3 className="font-display mt-1 text-lg font-semibold text-slate-900 dark:text-white">
                {lang === 'am' ? 'የግል የፈተና ካርድዎን ያውጡ' : 'Check Your Personal Exam Slip'}
              </h3>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
                {lang === 'am'
                  ? 'የተማሪ መለያዎን በማስገባት አዳራሽ፣ መቀመጫ ቁጥር፣ ፈታኝ እና Printable PDF ያግኙ።'
                  : 'Enter any Student ID to view your assigned hall, anti-cheat seat code, Ethiopian Local Time, and printable PDF slip.'}
              </p>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onQuickStudentLookup(quickId);
                }}
                className="mt-4 flex items-center gap-2"
              >
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={quickId}
                    onChange={(e) => setQuickId(e.target.value)}
                    placeholder="e.g. STU-2026-001 or STU001"
                    className="w-full rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] py-2 pr-3 pl-9 font-mono text-xs text-slate-900 focus:border-[#4F46E5] focus:outline-none dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:opacity-95 whitespace-nowrap shrink-0 cursor-pointer dark:from-[#6366F1] dark:to-[#0EA5E9]"
                >
                  {lang === 'am' ? 'ፈልግ' : 'Look Up'}
                </button>
              </form>
            </div>
          </div>
        </div>

        {/* 3-Step Workflow Strip */}
        <div className="mt-10 grid grid-cols-1 gap-6 border-t border-[#C3D2EC] pt-8 md:grid-cols-3 dark:border-slate-800">
          <div>
            <p className="font-mono text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]">
              {lang === 'am' ? 'ደረጃ 01' : 'Step 01'}
            </p>
            <h4 className="font-display mt-1 text-base font-semibold text-slate-900 dark:text-white">
              {lang === 'am' ? 'ኮርሶችን፣ አዳራሾችን እና ፈታኞችን ያስገቡ' : 'Configure Campuses, Halls & Proctors'}
            </h4>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {lang === 'am'
                ? 'ኮርሶችን፣ የምድር ወለል አዳራሾችን እና የፈታኞችን መረጃ በቀላሉ ያስተዳድሩ ወይም በCSV ያስገቡ።'
                : 'Manage courses, campus locations, specialized labs, accessible halls, and invigilators inline or via bulk CSV upload.'}
            </p>
          </div>
          <div>
            <p className="font-mono text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]">
              {lang === 'am' ? 'ደረጃ 02' : 'Step 02'}
            </p>
            <h4 className="font-display mt-1 text-base font-semibold text-slate-900 dark:text-white">
              {lang === 'am' ? 'ያለ ግጭት ያስሉ እና ያስተካክሉ' : 'Solve, Balance & Recover Outages'}
            </h4>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {lang === 'am'
                ? 'በአንድ ጠቅታ መርሐግብሩን ያስሉ፣ የተማሪ እረፍት ያስጠብቁ ወይም የአደጋ ጊዜ ጥገና ያካሂዱ።'
                : 'Generate clash-free timetables with automatic overflow splitting, wellness spacing, and minimal-disruption outage repair.'}
            </p>
          </div>
          <div>
            <p className="font-mono text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]">
              {lang === 'am' ? 'ደረጃ 03' : 'Step 03'}
            </p>
            <h4 className="font-display mt-1 text-base font-semibold text-slate-900 dark:text-white">
              {lang === 'am' ? 'ያትሙ እና ለተማሪዎች ያጋሩ' : 'Publish Bilingual Slips & Calendars'}
            </h4>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {lang === 'am'
                ? 'ተማሪዎች የመቀመጫ ቁጥራቸውን እና ሰዓታቸውን በአማርኛ ወይም በእንግሊዝኛ አውርደው ማተም ይችላሉ።'
                : 'Students and instructors view Ethiopian LT sessions, seat codes, submit requests, and export .ics, CSV, or PDF slips.'}
            </p>
          </div>
        </div>

        {/* Subtle Footer */}
        <footer className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-[#C3D2EC] pt-6 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#10B981]" />
            <span>
              {lang === 'am'
                ? 'ExamFlow የዩኒቨርሲቲ የፈተና ስርዓት · መጸው 2026'
                : 'ExamFlow Timetabling Platform · Fall 2026 Examination Suite'}
            </span>
          </div>
          <span>
            {courses.length} {t.coursesLabel} · {rooms.length} {t.roomsLabel} · {timeslots.length}{' '}
            {lang === 'am' ? 'ክፍለ ጊዜያት' : 'Sessions'} · {students.length} {t.studentsLabel}
          </span>
        </footer>
      </div>
    </div>
  );
}
