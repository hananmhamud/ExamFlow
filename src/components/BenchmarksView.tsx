import { useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import type { BenchmarkReport, Course, Language, Room, ScheduledExam } from '../types/examflow';
import { UI_TEXT } from '../utils/i18n';

interface BenchmarksViewProps {
  courses: Course[];
  rooms: Room[];
  schedule: ScheduledExam[];
  lang: Language;
  onOpenConflictGraph: () => void;
}

export function BenchmarksView({
  courses,
  rooms,
  schedule,
  lang,
  onOpenConflictGraph,
}: BenchmarksViewProps) {
  const t = UI_TEXT[lang];
  const [report, setReport] = useState<BenchmarkReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chartMetric, setChartMetric] = useState<'time' | 'backtracks'>('time');

  const runBenchmarks = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/benchmarks');
      if (!res.ok) throw new Error('Failed to compute solver benchmarks');
      const data = (await res.json()) as BenchmarkReport;
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load benchmarks');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runBenchmarks();
  }, []);

  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#B8C7E8] pb-5 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {t.benchTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.benchSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenConflictGraph}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#C3D2EC] bg-[#EFF4FD] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-[#E2EAF9] cursor-pointer dark:border-slate-700/80 dark:bg-[#111827]/80 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {lang === 'am' ? 'የግጭት ግራፍ ክፈት' : 'Inspect Conflict Graph & Matrix'}
          </button>
          <button
            type="button"
            onClick={runBenchmarks}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60 cursor-pointer dark:from-[#6366F1] dark:to-[#0EA5E9]"
          >
            <Play className="h-3.5 w-3.5" />
            {loading
              ? lang === 'am'
                ? 'በማስላት ላይ...'
                : 'Running Benchmarks...'
              : lang === 'am'
                ? 'ንጽጽሩን እንደገና አስኪድ'
                : 'Re-Run Benchmark Suite'}
          </button>
        </div>
      </div>

      {loading && (
        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="h-52 animate-pulse rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] dark:border-slate-800 dark:bg-[#111827]/80" />
          <div className="h-52 animate-pulse rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] dark:border-slate-800 dark:bg-[#111827]/80" />
        </div>
      )}

      {error && (
        <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
          {error}
        </div>
      )}

      {!loading && !error && report && (
        <div className="mt-6 space-y-6">
          {/* Side-by-side Algorithm Comparison */}
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="surface-elevated overflow-hidden rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] transition-transform duration-200 hover:-translate-y-0.5 dark:border-slate-800/90 dark:bg-[#111827]/80 dark:backdrop-blur-md">
              <div className="h-1 w-full bg-gradient-to-r from-[#4F46E5] to-[#10B981]" />
              <div className="p-6">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    MRV + Degree + Forward Checking
                  </h2>
                  <span className="text-xs font-semibold text-[#10B981] dark:text-[#34D399]">
                    {report.currentInstance.mrvFc.solved ? 'Optimal Solution Found' : 'Incomplete'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Prunes invalid slots immediately from neighbor domains and selects tightest-fitting
                  rooms first.
                </p>

                <div className="mt-5 grid grid-cols-4 gap-3 border-t border-[#C3D2EC] pt-4 dark:border-slate-800">
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Solve Time</p>
                    <p className="font-mono mt-1 text-lg font-bold text-[#10B981] tabular-nums dark:text-[#34D399]">
                      {report.currentInstance.mrvFc.solveTimeMs.toFixed(2)} ms
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Backtracks</p>
                    <p className="font-mono mt-1 text-lg font-bold text-slate-900 tabular-nums dark:text-white">
                      {report.currentInstance.mrvFc.backtracks}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Nodes Visited</p>
                    <p className="font-mono mt-1 text-lg font-bold text-slate-900 tabular-nums dark:text-white">
                      {report.currentInstance.mrvFc.nodesVisited}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Pruned Values</p>
                    <p className="font-mono mt-1 text-lg font-bold text-[#4F46E5] tabular-nums dark:text-[#38BDF8]">
                      {report.currentInstance.mrvFc.prunedCount}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="surface-elevated overflow-hidden rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] transition-transform duration-200 hover:-translate-y-0.5 dark:border-slate-800/90 dark:bg-[#111827]/80 dark:backdrop-blur-md">
              <div className="h-1 w-full bg-gradient-to-r from-[#F59E0B] to-[#EF4444]" />
              <div className="p-6">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Naive Backtracking (Baseline)
                  </h2>
                  <span
                    className={`text-xs font-semibold ${
                      report.currentInstance.naive.timedOut
                        ? 'text-[#EF4444]'
                        : 'text-[#F59E0B]'
                    }`}
                  >
                    {report.currentInstance.naive.timedOut
                      ? 'Hit Node/Time Cap'
                      : report.currentInstance.naive.solved
                        ? 'Solved (Unordered)'
                        : 'Failed'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Static course ordering without domain pruning, degree tie-breaking, or best-fit
                  room ordering.
                </p>

                <div className="mt-5 grid grid-cols-3 gap-3 border-t border-[#C3D2EC] pt-4 dark:border-slate-800">
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Solve Time</p>
                    <p className="font-mono mt-1 text-lg font-bold text-slate-900 tabular-nums dark:text-white">
                      {report.currentInstance.naive.solveTimeMs.toFixed(2)} ms
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Backtracks</p>
                    <p className="font-mono mt-1 text-lg font-bold text-slate-900 tabular-nums dark:text-white">
                      {report.currentInstance.naive.backtracks.toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Nodes Visited</p>
                    <p className="font-mono mt-1 text-lg font-bold text-slate-900 tabular-nums dark:text-white">
                      {report.currentInstance.naive.nodesVisited.toLocaleString()}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Scalability Chart */}
          <div className="surface-elevated rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-6 dark:border-slate-800/90 dark:bg-[#111827]/80 dark:backdrop-blur-md">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Scalability Curve Across Problem Sizes
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Measured runtime and search effort from 8 up to {report.currentInstance.courseCount}{' '}
                  courses ({report.currentInstance.edgeCount} conflict edges).
                </p>
              </div>

              <div className="flex items-center rounded-xl border border-[#B8C7E8] bg-[#D7E2F7] p-1 dark:border-slate-800 dark:bg-[#090D16]">
                <button
                  type="button"
                  onClick={() => setChartMetric('time')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                    chartMetric === 'time'
                      ? 'bg-[#4F46E5] text-white shadow-xs dark:bg-[#1E293B] dark:text-[#38BDF8]'
                      : 'text-slate-700 hover:text-slate-950 dark:text-slate-300'
                  }`}
                >
                  Solve Time (ms)
                </button>
                <button
                  type="button"
                  onClick={() => setChartMetric('backtracks')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                    chartMetric === 'backtracks'
                      ? 'bg-[#4F46E5] text-white shadow-xs dark:bg-[#1E293B] dark:text-[#38BDF8]'
                      : 'text-slate-700 hover:text-slate-950 dark:text-slate-300'
                  }`}
                >
                  Nodes Visited
                </button>
              </div>
            </div>

            <div className="mt-6">
              <ScalabilityChart points={report.scalabilityCurve} metric={chartMetric} />
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#C3D2EC] text-slate-600 dark:border-slate-800 dark:text-slate-400">
                  <tr>
                    <th className="py-2 font-semibold">Courses</th>
                    <th className="py-2 font-semibold">Conflict Edges</th>
                    <th className="py-2 text-right font-semibold">MRV+FC Time</th>
                    <th className="py-2 text-right font-semibold">MRV+FC Backtracks</th>
                    <th className="py-2 text-right font-semibold">Naive Time</th>
                    <th className="py-2 text-right font-semibold">Naive Nodes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#C3D2EC]/70 dark:divide-slate-800">
                  {report.scalabilityCurve.map((pt) => (
                    <tr key={pt.courseCount}>
                      <td className="py-2 font-mono font-semibold text-slate-900 tabular-nums dark:text-white">
                        {pt.courseCount}
                      </td>
                      <td className="py-2 font-mono text-slate-600 tabular-nums dark:text-slate-300">
                        {pt.edgeCount}
                      </td>
                      <td className="py-2 text-right font-mono font-semibold text-[#10B981] tabular-nums">
                        {pt.mrvFcTimeMs.toFixed(2)} ms
                      </td>
                      <td className="py-2 text-right font-mono text-slate-700 tabular-nums dark:text-slate-200">
                        {pt.mrvFcBacktracks}
                      </td>
                      <td className="py-2 text-right font-mono text-slate-700 tabular-nums dark:text-slate-200">
                        {pt.naiveTimeMs.toFixed(2)} ms {pt.naiveTimedOut ? '(cap)' : ''}
                      </td>
                      <td className="py-2 text-right font-mono text-slate-700 tabular-nums dark:text-slate-200">
                        {pt.naiveNodes.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Per-Course Heuristic Telemetry */}
          <div className="surface-elevated rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-6 dark:border-slate-800/90 dark:bg-[#111827]/80 dark:backdrop-blur-md">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Heuristic & Best-Fit Room Trace
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Shows MRV remaining domain size at assignment time, conflict degree, and spare room
              seat slack.
            </p>

            <div className="mt-4 max-h-80 overflow-y-auto rounded-xl border border-[#C3D2EC]/80 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-[#C3D2EC] bg-[#E2EAF9] text-slate-700 dark:border-slate-800 dark:bg-[#090D16] dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Course</th>
                    <th className="px-3 py-2 font-semibold">Assigned Room</th>
                    <th className="px-3 py-2 text-right font-semibold">Enrolled / Cap</th>
                    <th className="px-3 py-2 text-right font-semibold">MRV Domain</th>
                    <th className="px-3 py-2 text-right font-semibold">Degree Score</th>
                    <th className="px-3 py-2 text-right font-semibold">Unused Seats</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#C3D2EC]/70 dark:divide-slate-800">
                  {schedule.slice(0, 25).map((item) => {
                    const c = courseMap.get(item.courseId);
                    const r = roomMap.get(item.roomId);
                    if (!c || !r) return null;
                    const slack = r.capacity - c.enrolledCount;
                    return (
                      <tr key={item.courseId}>
                        <td className="px-3 py-2">
                          <span className="font-mono font-semibold text-[#4F46E5] dark:text-[#6366F1]">
                            {c.code}
                          </span>{' '}
                          <span className="text-slate-700 dark:text-slate-300">{c.title}</span>
                        </td>
                        <td className="px-3 py-2 text-slate-700 dark:text-slate-300">{r.name}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                          {c.enrolledCount}/{r.capacity}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {item.mrvDomainSize ?? '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {item.degreeScore ?? '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {slack >= 0 ? slack : `${slack} (over)`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ScalabilityChart({
  points,
  metric,
}: {
  points: BenchmarkReport['scalabilityCurve'];
  metric: 'time' | 'backtracks';
}) {
  if (points.length === 0) return null;

  const width = 760;
  const height = 240;
  const padL = 56;
  const padR = 24;
  const padT = 20;
  const padB = 34;

  const getValA = (p: BenchmarkReport['scalabilityCurve'][number]) =>
    metric === 'time' ? p.mrvFcTimeMs : p.mrvFcNodes;
  const getValB = (p: BenchmarkReport['scalabilityCurve'][number]) =>
    metric === 'time' ? p.naiveTimeMs : p.naiveNodes;

  const maxY = Math.max(
    1,
    ...points.map((p) => Math.max(getValA(p), getValB(p))),
  );

  const xAt = (idx: number) =>
    points.length === 1
      ? width / 2
      : padL + (idx / (points.length - 1)) * (width - padL - padR);
  const yAt = (val: number) =>
    height - padB - (val / maxY) * (height - padT - padB);

  const pathA = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i)} ${yAt(getValA(p))}`)
    .join(' ');
  const pathB = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i)} ${yAt(getValB(p))}`)
    .join(' ');
  const areaB =
    points.length > 0
      ? `${pathB} L ${xAt(points.length - 1)} ${height - padB} L ${xAt(0)} ${height - padB} Z`
      : '';
  const areaA =
    points.length > 0
      ? `${pathA} L ${xAt(points.length - 1)} ${height - padB} L ${xAt(0)} ${height - padB} Z`
      : '';

  return (
    <div>
      <div className="mb-2 flex items-center gap-6 text-xs">
        <span className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-200">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#4F46E5]" />
          MRV + Forward Checking
        </span>
        <span className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-200">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#EF4444]" />
          Naive Backtracking
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full">
        <defs>
          <linearGradient id="naiveArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#EF4444" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#EF4444" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="mrvArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4F46E5" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#4F46E5" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
          const y = height - padB - frac * (height - padT - padB);
          const label = Math.round(maxY * frac);
          return (
            <g key={frac}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-700/70"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 font-mono text-[10px]"
              >
                {label}
              </text>
            </g>
          );
        })}

        {areaB && <path d={areaB} fill="url(#naiveArea)" />}
        {areaA && <path d={areaA} fill="url(#mrvArea)" />}
        <path d={pathB} fill="none" stroke="#EF4444" strokeWidth={2.2} strokeLinecap="round" />
        <path d={pathA} fill="none" stroke="#4F46E5" strokeWidth={2.6} strokeLinecap="round" />

        {points.map((p, idx) => (
          <g key={p.courseCount}>
            <circle cx={xAt(idx)} cy={yAt(getValB(p))} r={4} fill="#EF4444" />
            <circle cx={xAt(idx)} cy={yAt(getValA(p))} r={4} fill="#4F46E5" />
            <text
              x={xAt(idx)}
              y={height - 10}
              textAnchor="middle"
              className="fill-slate-500 font-mono text-[10px] dark:fill-slate-400"
            >
              {p.courseCount} courses
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
