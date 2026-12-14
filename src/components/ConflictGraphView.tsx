import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, ZoomIn, ZoomOut } from 'lucide-react';
import type {
  ConflictGraphEdge,
  ConflictGraphNode,
  ConflictMatrixData,
  Language,
  Room,
  ScheduledExam,
  TimeSlot,
} from '../types/examflow';
import { UI_TEXT } from '../utils/i18n';

interface ConflictGraphViewProps {
  schedule: ScheduledExam[];
  rooms: Room[];
  timeslots: TimeSlot[];
  lang: Language;
}

const DEPT_COLORS: Record<string, string> = {
  'Computer Science': '#4F46E5',
  Mathematics: '#0EA5E9',
  Physics: '#8B5CF6',
  'Electrical Engineering': '#10B981',
  Economics: '#F59E0B',
  Biology: '#EC4899',
  Chemistry: '#14B8A6',
  Humanities: '#64748B',
};

function getDeptColor(dept: string): string {
  return DEPT_COLORS[dept] ?? '#6366F1';
}

export function ConflictGraphView({
  schedule,
  rooms,
  timeslots,
  lang,
}: ConflictGraphViewProps) {
  const t = UI_TEXT[lang];
  const [nodes, setNodes] = useState<ConflictGraphNode[]>([]);
  const [edges, setEdges] = useState<ConflictGraphEdge[]>([]);
  const [matrixData, setMatrixData] = useState<ConflictMatrixData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [hoveredCourseId, setHoveredCourseId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [deptFilter, setDeptFilter] = useState('all');
  const [minWeight, setMinWeight] = useState(4);
  const [viewMode, setViewMode] = useState<'graph' | 'matrix'>('graph');
  const [hoveredCell, setHoveredCell] = useState<{
    rowIdx: number;
    colIdx: number;
    rowCode: string;
    colCode: string;
    weight: number;
  } | null>(null);

  const fetchGraph = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/conflict-graph');
      if (!res.ok) throw new Error('Failed to load conflict graph');
      const data = (await res.json()) as {
        nodes: ConflictGraphNode[];
        edges: ConflictGraphEdge[];
        matrixData: ConflictMatrixData;
      };
      setNodes(data.nodes);
      setEdges(data.edges);
      setMatrixData(data.matrixData);
      if (!selectedCourseId && data.nodes.length > 0) {
        const highest = [...data.nodes].sort((a, b) => b.degree - a.degree)[0];
        setSelectedCourseId(highest.courseId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch conflict graph');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchGraph();
  }, []);

  const departments = useMemo(
    () => Array.from(new Set(nodes.map((n) => n.department))).sort(),
    [nodes],
  );

  const filteredNodes = useMemo(
    () => nodes.filter((n) => deptFilter === 'all' || n.department === deptFilter),
    [nodes, deptFilter],
  );

  const filteredNodeIds = useMemo(
    () => new Set(filteredNodes.map((n) => n.courseId)),
    [filteredNodes],
  );

  const filteredEdges = useMemo(
    () =>
      edges.filter(
        (e) =>
          e.weight >= minWeight &&
          filteredNodeIds.has(e.source) &&
          filteredNodeIds.has(e.target),
      ),
    [edges, minWeight, filteredNodeIds],
  );

  const positionedNodes = useMemo(() => {
    const sorted = [...filteredNodes].sort((a, b) =>
      `${a.department} ${a.code}`.localeCompare(`${b.department} ${b.code}`),
    );
    const cx = 360;
    const cy = 270;
    const rx = 275;
    const ry = 205;
    const count = Math.max(sorted.length, 1);

    return sorted.map((node, idx) => {
      const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
      return {
        ...node,
        x: cx + rx * Math.cos(angle),
        y: cy + ry * Math.sin(angle),
      };
    });
  }, [filteredNodes]);

  const posMap = useMemo(
    () => new Map(positionedNodes.map((n) => [n.courseId, n])),
    [positionedNodes],
  );

  const activeFocusId = hoveredCourseId ?? selectedCourseId;

  const selectedNode = useMemo(
    () => nodes.find((n) => n.courseId === selectedCourseId) ?? null,
    [nodes, selectedCourseId],
  );

  const selectedNeighbors = useMemo(() => {
    if (!activeFocusId) return [];
    const nodeMap = new Map(nodes.map((n) => [n.courseId, n]));
    return edges
      .filter((e) => e.source === activeFocusId || e.target === activeFocusId)
      .map((e) => {
        const otherId = e.source === activeFocusId ? e.target : e.source;
        return {
          course: nodeMap.get(otherId),
          weight: e.weight,
        };
      })
      .filter((x): x is { course: ConflictGraphNode; weight: number } => Boolean(x.course))
      .sort((a, b) => b.weight - a.weight);
  }, [activeFocusId, edges, nodes]);

  const scheduleMap = useMemo(() => new Map(schedule.map((s) => [s.courseId, s])), [schedule]);
  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const slotMap = useMemo(() => new Map(timeslots.map((t) => [t.id, t])), [timeslots]);

  const selectedSchedule = selectedCourseId ? scheduleMap.get(selectedCourseId) : undefined;
  const selectedSlot = selectedSchedule ? slotMap.get(selectedSchedule.timeslotId) : undefined;
  const selectedRoom = selectedSchedule ? roomMap.get(selectedSchedule.roomId) : undefined;

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#B8C7E8] pb-5 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {t.graphTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.graphSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center rounded-xl border border-[#B8C7E8] bg-[#D7E2F7] p-1 dark:border-slate-800 dark:bg-[#111827]">
            <button
              type="button"
              onClick={() => setViewMode('graph')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                viewMode === 'graph'
                  ? 'bg-[#4F46E5] text-white shadow-xs dark:bg-[#1E293B] dark:text-[#38BDF8]'
                  : 'text-slate-700 hover:text-slate-950 dark:text-slate-300'
              }`}
            >
              {lang === 'am' ? 'የግጭት ግራፍ' : 'Adjacency Graph'}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('matrix')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                viewMode === 'matrix'
                  ? 'bg-[#4F46E5] text-white shadow-xs dark:bg-[#1E293B] dark:text-[#38BDF8]'
                  : 'text-slate-700 hover:text-slate-950 dark:text-slate-300'
              }`}
            >
              {lang === 'am' ? '2D ማትሪክስ' : '2D Matrix'}
            </button>
          </div>

          <button
            type="button"
            onClick={fetchGraph}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#C3D2EC] bg-[#EFF4FD] px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-[#E2EAF9] cursor-pointer dark:border-slate-700/80 dark:bg-[#111827]/80 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {lang === 'am' ? 'አድስ' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* Controls Strip */}
      <div className="surface-elevated mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-4 dark:border-slate-800/90 dark:bg-[#111827]/80 dark:backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <label htmlFor="graph-dept" className="text-xs text-slate-600 dark:text-slate-400">
              {lang === 'am' ? 'ትምህርት ክፍል፡' : 'Department:'}
            </label>
            <select
              id="graph-dept"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
            >
              <option value="all">
                {lang === 'am' ? `ሁሉም (${nodes.length})` : `All Departments (${nodes.length})`}
              </option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {viewMode === 'graph' && (
            <>
              <div className="flex items-center gap-2">
                <label htmlFor="edge-weight" className="text-xs text-slate-500 dark:text-slate-400">
                  {lang === 'am' ? 'ዝቅተኛ የጋራ ተማሪዎች፡' : 'Min Shared Students:'}
                </label>
                <input
                  id="edge-weight"
                  type="range"
                  min={1}
                  max={30}
                  value={minWeight}
                  onChange={(e) => setMinWeight(Number(e.target.value))}
                  className="accent-[#4F46E5]"
                />
                <span className="font-mono text-xs font-semibold text-slate-800 tabular-nums dark:text-slate-200">
                  {minWeight}+
                </span>
              </div>

              <div className="flex items-center gap-1 rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] p-0.5 dark:border-slate-700 dark:bg-[#090D16]">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.15).toFixed(2))))}
                  aria-label="Zoom out graph"
                  className="rounded-lg p-1.5 text-slate-700 hover:bg-[#EFF4FD] hover:text-slate-900 cursor-pointer dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  className="px-2 font-mono text-[11px] font-semibold text-slate-700 tabular-nums cursor-pointer dark:text-slate-200"
                  title="Reset zoom"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
                  aria-label="Zoom in graph"
                  className="rounded-lg p-1.5 text-slate-700 hover:bg-[#EFF4FD] hover:text-slate-900 cursor-pointer dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span>
            {lang === 'am' ? 'ኮርሶች፡' : 'Nodes:'}{' '}
            <strong className="font-mono text-slate-900 dark:text-white">{filteredNodes.length}</strong>
          </span>
          <span>
            {lang === 'am' ? 'የግጭት መስመሮች፡' : 'Conflict Edges:'}{' '}
            <strong className="font-mono text-slate-900 dark:text-white">{filteredEdges.length}</strong>
          </span>
        </div>
      </div>

      {loading && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="h-[460px] animate-pulse rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] lg:col-span-8 dark:border-slate-800 dark:bg-[#111827]/80" />
          <div className="h-[460px] animate-pulse rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] lg:col-span-4 dark:border-slate-800 dark:bg-[#111827]/80" />
        </div>
      )}

      {error && (
        <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* GRAPH VIEW */}
      {!loading && !error && viewMode === 'graph' && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="surface-elevated overflow-hidden rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-4 lg:col-span-8 dark:border-slate-800/90 dark:bg-[#111827]/80 dark:backdrop-blur-md">
            <div className="overflow-auto rounded-xl border border-[#C3D2EC]/70 bg-[#E2EAF9]/90 dark:border-slate-800/70 dark:bg-[#090D16]/75">
              <svg
                viewBox="0 0 720 540"
                style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                className="h-auto w-full select-none transition-transform duration-200"
                role="img"
                aria-label="Exam conflict graph"
              >
                <defs>
                  <pattern id="graph-dots" width="24" height="24" patternUnits="userSpaceOnUse">
                    <circle cx="2" cy="2" r="1" className="fill-slate-300/70 dark:fill-slate-700/60" />
                  </pattern>
                </defs>
                <rect width="720" height="540" fill="url(#graph-dots)" />

                {/* Edges */}
                {filteredEdges.map((edge) => {
                  const s = posMap.get(edge.source);
                  const tr = posMap.get(edge.target);
                  if (!s || !tr) return null;
                  const isHighlighted =
                    activeFocusId === edge.source || activeFocusId === edge.target;
                  return (
                    <line
                      key={`${edge.source}-${edge.target}`}
                      x1={s.x}
                      y1={s.y}
                      x2={tr.x}
                      y2={tr.y}
                      stroke={isHighlighted ? '#4F46E5' : '#94A3B8'}
                      strokeOpacity={activeFocusId ? (isHighlighted ? 0.9 : 0.1) : 0.28}
                      strokeWidth={isHighlighted ? Math.min(4.5, 1.2 + edge.weight / 10) : Math.min(3.2, 0.7 + edge.weight / 14)}
                    />
                  );
                })}

                {/* Nodes */}
                {positionedNodes.map((node) => {
                  const isSelected = node.courseId === selectedCourseId;
                  const isHovered = node.courseId === hoveredCourseId;
                  const isNeighbor = selectedNeighbors.some(
                    (nb) => nb.course.courseId === node.courseId,
                  );
                  const dimmed = Boolean(activeFocusId && !isSelected && !isHovered && !isNeighbor);
                  const radius = Math.max(7, Math.min(16, 6 + node.degree * 0.45));
                  const color = getDeptColor(node.department);

                  const dx = node.x - 360;
                  const dy = node.y - 270;
                  const len = Math.hypot(dx, dy) || 1;
                  const lx = node.x + (dx / len) * (radius + 13);
                  const ly = node.y + (dy / len) * (radius + 13);

                  return (
                    <g
                      key={node.courseId}
                      onClick={() => setSelectedCourseId(node.courseId)}
                      onMouseEnter={() => setHoveredCourseId(node.courseId)}
                      onMouseLeave={() => setHoveredCourseId(null)}
                      className="cursor-pointer transition-opacity duration-150"
                      opacity={dimmed ? 0.22 : 1}
                    >
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={isSelected || isHovered ? radius + 3.5 : radius}
                        fill={color}
                        stroke={isSelected || isHovered ? '#0F172A' : '#EFF4FD'}
                        strokeWidth={isSelected || isHovered ? 2.5 : 1.5}
                      />
                      <text
                        x={lx}
                        y={ly}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        paintOrder="stroke"
                        strokeWidth={3}
                        className="fill-slate-800 stroke-[#E2EAF9] font-mono text-[9px] font-semibold dark:fill-slate-100 dark:stroke-[#090D16]"
                      >
                        {node.code}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[#C3D2EC] pt-3 text-[11px] text-slate-600 dark:border-slate-800 dark:text-slate-300">
              {departments.map((dept) => (
                <span key={dept} className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: getDeptColor(dept) }}
                  />
                  {dept}
                </span>
              ))}
            </div>
          </div>

          {/* Node Inspector Panel */}
          <div className="surface-elevated rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-6 lg:col-span-4 dark:border-slate-800/90 dark:bg-[#111827]/80 dark:backdrop-blur-md">
            {selectedNode ? (
              <div>
                <div className="flex items-center justify-between border-b border-[#C3D2EC] pb-4 dark:border-slate-800">
                  <div>
                    <span className="font-mono text-xs font-bold text-[#4F46E5] dark:text-[#38BDF8]">
                      {selectedNode.code}
                    </span>
                    <h2 className="font-display mt-0.5 text-base font-semibold text-slate-900 dark:text-white">
                      {selectedNode.title}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {selectedNode.department} · {selectedNode.enrolledCount}{' '}
                      {lang === 'am' ? 'ተማሪዎች' : 'enrolled'}
                    </p>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 border-b border-[#C3D2EC] pb-4 dark:border-slate-800">
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {lang === 'am' ? 'የግጭት ደረጃ' : 'Graph Degree'}
                    </p>
                    <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums dark:text-white">
                      {selectedNode.degree} {lang === 'am' ? 'ኮርሶች' : 'courses'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {lang === 'am' ? 'የጋራ ግንኙነቶች' : 'Shared Edges'}
                    </p>
                    <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums dark:text-white">
                      {selectedNode.totalSharedStudents} {lang === 'am' ? 'መስመሮች' : 'links'}
                    </p>
                  </div>
                </div>

                {selectedSlot && selectedRoom && (
                  <div className="mt-4 border-b border-[#C3D2EC] pb-4 text-xs dark:border-slate-800">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {lang === 'am' ? 'የተመደበ ሰዓት እና አዳራሽ' : 'Current Assigned Window'}
                    </p>
                    <p className="font-mono mt-1 font-semibold text-slate-900 dark:text-white">
                      {selectedSlot.label}
                    </p>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                      {selectedRoom.name} ({selectedRoom.capacity} seats)
                    </p>
                  </div>
                )}

                <div className="mt-4">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {lang === 'am' ? 'የሚጋጩ ጎረቤት ፈተናዎች' : 'Conflicting Neighbor Exams'} (
                    {selectedNeighbors.length})
                  </p>
                  <div className="mt-2 max-h-64 divide-y divide-[#C3D2EC]/70 overflow-y-auto dark:divide-slate-800/70">
                    {selectedNeighbors.map(({ course, weight }) => (
                      <button
                        key={course.courseId}
                        type="button"
                        onClick={() => setSelectedCourseId(course.courseId)}
                        className="flex w-full items-center justify-between rounded-lg px-1.5 py-2 text-left text-xs transition-colors hover:bg-[#E2EAF9] cursor-pointer dark:hover:bg-slate-800/50"
                      >
                        <div className="min-w-0 pr-2">
                          <span className="font-mono font-semibold text-[#4F46E5] dark:text-[#38BDF8]">
                            {course.code}
                          </span>{' '}
                          <span className="truncate text-slate-700 dark:text-slate-300">
                            {course.title}
                          </span>
                        </div>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums shrink-0 dark:text-white">
                          {weight}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">Click any course node to inspect conflicts.</p>
            )}
          </div>
        </div>
      )}

      {/* 2D CONFLICT MATRIX HEATMAP */}
      {!loading && !error && viewMode === 'matrix' && matrixData && (
        <div className="surface-elevated mt-6 rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-6 dark:border-slate-800/90 dark:bg-[#111827]/80 dark:backdrop-blur-md">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {lang === 'am' ? 'ባለ 2D የግጭት ማትሪክስ' : '2D Conflict Matrix Heatmap'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'am'
                  ? 'እያንዳንዱ ሳጥን በሁለቱ ኮርሶች ውስጥ የተመዘገቡ የጋራ ተማሪዎችን ብዛት ያሳያል።'
                  : 'Cell (i, j) displays the exact number of students enrolled in both Course i and Course j.'}
              </p>
            </div>
            <div className="font-mono text-xs font-medium text-[#4F46E5] dark:text-[#38BDF8]">
              {hoveredCell
                ? `${hoveredCell.rowCode} × ${hoveredCell.colCode}: ${hoveredCell.weight} shared students`
                : lang === 'am'
                  ? 'የጋራ ተማሪዎችን ለማየት በሳጥኖቹ ላይ ይንኩ'
                  : 'Hover any cell to inspect shared enrollment count'}
            </div>
          </div>

          <div className="overflow-x-auto" onMouseLeave={() => setHoveredCell(null)}>
            <div className="inline-block min-w-max">
              <div className="flex">
                <div className="w-20 shrink-0" />
                {matrixData.courses.map((c, j) => (
                  <div
                    key={c.id}
                    className={`w-6 shrink-0 -rotate-45 origin-bottom-left pb-1 font-mono text-[9px] transition-colors ${
                      hoveredCell?.colIdx === j
                        ? 'font-bold text-[#4F46E5] dark:text-[#38BDF8]'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {c.code}
                  </div>
                ))}
              </div>

              {matrixData.courses.map((rowCourse, i) => (
                <div key={rowCourse.id} className="flex items-center">
                  <div
                    className={`w-20 shrink-0 pr-2 text-right font-mono text-[10px] font-medium transition-colors ${
                      hoveredCell?.rowIdx === i
                        ? 'font-bold text-[#4F46E5] dark:text-[#38BDF8]'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {rowCourse.code}
                  </div>
                  {matrixData.courses.map((colCourse, j) => {
                    const weight = matrixData.matrix[i]?.[j] ?? 0;
                    const ratio =
                      matrixData.maxWeight > 0 ? weight / matrixData.maxWeight : 0;
                    const isCrosshair = hoveredCell?.rowIdx === i || hoveredCell?.colIdx === j;
                    const bg =
                      i === j
                        ? 'bg-[#B8C7E8] dark:bg-slate-700'
                        : weight === 0
                          ? isCrosshair
                            ? 'bg-indigo-200/80 dark:bg-slate-800/90'
                            : 'bg-[#DCE6F8] dark:bg-[#090D16]'
                          : ratio > 0.65
                            ? 'bg-[#EF4444]/85 text-white'
                            : ratio > 0.35
                              ? 'bg-[#F59E0B]/85 text-slate-950'
                              : 'bg-[#4F46E5]/75 text-white dark:bg-[#6366F1]/80';

                    return (
                      <div
                        key={`${rowCourse.id}-${colCourse.id}`}
                        onMouseEnter={() =>
                          setHoveredCell({
                            rowIdx: i,
                            colIdx: j,
                            rowCode: rowCourse.code,
                            colCode: colCourse.code,
                            weight,
                          })
                        }
                        className={`m-[1px] flex h-5 w-5 shrink-0 items-center justify-center rounded-[3px] font-mono text-[8px] tabular-nums transition-transform ${
                          hoveredCell?.rowIdx === i && hoveredCell?.colIdx === j
                            ? 'scale-125 ring-2 ring-[#4F46E5] dark:ring-[#38BDF8]'
                            : ''
                        } ${bg}`}
                      >
                        {i !== j && weight > 0 ? weight : ''}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

