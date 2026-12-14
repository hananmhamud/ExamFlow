import { useMemo, useState } from 'react';
import { AlertTriangle, Building2, CheckCircle2, ShieldAlert, Wrench, X } from 'lucide-react';
import type {
  Course,
  Language,
  OutageRepairReport,
  Room,
  ScheduledExam,
  TimeSlot,
} from '../types/examflow';
import { formatSlotDisplay, UI_TEXT } from '../utils/i18n';

interface EmergencyRepairModalProps {
  open: boolean;
  rooms: Room[];
  timeslots: TimeSlot[];
  courses: Course[];
  schedule: ScheduledExam[];
  lastReport: OutageRepairReport | null;
  lang: Language;
  isRepairing: boolean;
  onClose: () => void;
  onRunRepair: (payload: {
    unavailableRoomIds: string[];
    unavailableBuildings?: string[];
    unavailableTimeslotIds: string[];
    outageReason: string;
  }) => Promise<void>;
}

export function EmergencyRepairModal({
  open,
  rooms,
  timeslots,
  courses,
  schedule,
  lastReport,
  lang,
  isRepairing,
  onClose,
  onRunRepair,
}: EmergencyRepairModalProps) {
  const [selectedRoomIds, setSelectedRoomIds] = useState<string[]>([]);
  const [selectedBuildings, setSelectedBuildings] = useState<string[]>([]);
  const [selectedSlotIds, setSelectedSlotIds] = useState<string[]>([]);
  const [outageReason, setOutageReason] = useState('Building power / HVAC outage');

  const t = UI_TEXT[lang];
  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  const buildings = useMemo(() => {
    const grouped = new Map<string, { building: string; campus: string; roomCount: number }>();
    for (const r of rooms) {
      const existing = grouped.get(r.building);
      if (existing) {
        existing.roomCount += 1;
      } else {
        grouped.set(r.building, {
          building: r.building,
          campus: r.campus,
          roomCount: 1,
        });
      }
    }
    return Array.from(grouped.values()).sort((a, b) => a.building.localeCompare(b.building));
  }, [rooms]);

  const effectiveBadRooms = useMemo(() => {
    const set = new Set(selectedRoomIds);
    const buildingSet = new Set(selectedBuildings);
    for (const r of rooms) {
      if (buildingSet.has(r.building)) set.add(r.id);
    }
    return set;
  }, [rooms, selectedRoomIds, selectedBuildings]);

  const impactedPreview = useMemo(() => {
    const badSlots = new Set(selectedSlotIds);
    return schedule.filter((s) => {
      if (badSlots.has(s.timeslotId)) return true;
      const allocs =
        s.allocations && s.allocations.length > 0 ? s.allocations : [{ roomId: s.roomId }];
      return allocs.some((a) => effectiveBadRooms.has(a.roomId));
    });
  }, [schedule, effectiveBadRooms, selectedSlotIds]);

  if (!open) return null;

  const toggleRoom = (id: string) => {
    setSelectedRoomIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleBuilding = (b: string) => {
    setSelectedBuildings((prev) =>
      prev.includes(b) ? prev.filter((x) => x !== b) : [...prev, b],
    );
  };

  const toggleSlot = (id: string) => {
    setSelectedSlotIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleSubmit = async () => {
    if (
      selectedRoomIds.length === 0 &&
      selectedBuildings.length === 0 &&
      selectedSlotIds.length === 0
    ) {
      return;
    }
    await onRunRepair({
      unavailableRoomIds: selectedRoomIds,
      unavailableBuildings: selectedBuildings,
      unavailableTimeslotIds: selectedSlotIds,
      outageReason: outageReason.trim() || 'Emergency Outage Repair',
    });
  };

  const hasSelection =
    selectedRoomIds.length > 0 || selectedBuildings.length > 0 || selectedSlotIds.length > 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.repairTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] shadow-2xl dark:border-slate-700/80 dark:bg-[#111827]/95 dark:backdrop-blur-md">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#C3D2EC] px-6 py-4 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-xl bg-rose-50 p-2 text-[#EF4444] dark:bg-rose-950/50">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                {t.repairTitle}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {t.repairSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-xl p-1.5 text-slate-500 hover:bg-[#E2EAF9] hover:text-slate-800 cursor-pointer dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t.repairReasonLabel}
            </label>
            <input
              type="text"
              value={outageReason}
              onChange={(e) => setOutageReason(e.target.value)}
              placeholder="e.g. Central Hall power outage or wing maintenance"
              className="mt-1 w-full rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-2 text-xs text-slate-900 focus:border-[#4F46E5] focus:outline-none dark:border-slate-700 dark:bg-[#090D16] dark:text-white"
            />
          </div>

          {/* Buildings Selector */}
          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <Building2 className="h-3.5 w-3.5 text-[#EF4444]" />
              {t.repairBuildingsLabel} ({selectedBuildings.length})
            </p>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {buildings.map((b) => {
                const checked = selectedBuildings.includes(b.building);
                return (
                  <label
                    key={b.building}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'border-[#EF4444] bg-rose-50/80 text-rose-900 dark:border-rose-600 dark:bg-rose-950/30 dark:text-rose-200'
                        : 'border-[#B8C7E8] bg-[#E2EAF9] text-slate-700 hover:border-[#94A9D6] dark:border-slate-700 dark:bg-[#090D16] dark:text-slate-200'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleBuilding(b.building)}
                        className="accent-[#EF4444]"
                      />
                      <span className="truncate font-medium">{b.building}</span>
                    </span>
                    <span className="font-mono text-[10px] text-slate-500 shrink-0 dark:text-slate-400">
                      {b.roomCount} {lang === 'am' ? 'ክፍል' : 'rooms'}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* Rooms */}
            <div>
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {t.repairRoomsLabel} ({selectedRoomIds.length})
              </p>
              <div className="mt-2 max-h-52 space-y-1.5 overflow-y-auto rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] p-2.5 dark:border-slate-700 dark:bg-[#090D16]">
                {rooms.map((r) => {
                  const checked = selectedRoomIds.includes(r.id) || selectedBuildings.includes(r.building);
                  return (
                    <label
                      key={r.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'border-[#EF4444] bg-rose-50/80 text-rose-900 dark:border-rose-600 dark:bg-rose-950/30 dark:text-rose-200'
                          : 'border-transparent bg-[#F4F7FE] text-slate-700 hover:border-[#B8C7E8] dark:bg-[#111827] dark:text-slate-200 dark:hover:border-slate-700'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={selectedBuildings.includes(r.building)}
                          onChange={() => toggleRoom(r.id)}
                          className="accent-[#EF4444]"
                        />
                        <span className="truncate font-medium">
                          {r.name} · <span className="text-slate-400">{r.campus}</span>
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0 dark:text-slate-400">
                        {r.capacity}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Time Slots */}
            <div>
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {t.repairSlotsLabel} ({selectedSlotIds.length})
              </p>
              <div className="mt-2 max-h-52 space-y-1.5 overflow-y-auto rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] p-2.5 dark:border-slate-700 dark:bg-[#090D16]">
                {timeslots.map((slot) => {
                  const checked = selectedSlotIds.includes(slot.id);
                  return (
                    <label
                      key={slot.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'border-[#EF4444] bg-rose-50/80 text-rose-900 dark:border-rose-600 dark:bg-rose-950/30 dark:text-rose-200'
                          : 'border-transparent bg-[#F4F7FE] text-slate-700 hover:border-[#B8C7E8] dark:bg-[#111827] dark:text-slate-200 dark:hover:border-slate-700'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSlot(slot.id)}
                          className="accent-[#EF4444]"
                        />
                        <span className="truncate">{formatSlotDisplay(slot, lang)}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Impact Preview */}
          <div className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] p-4 dark:border-slate-700 dark:bg-[#090D16]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-900 dark:text-white">
                {lang === 'am' ? 'የተጎዱ ፈተናዎች ቅድመ-እይታ' : 'Disruption Impact Preview'}
              </span>
              <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                <strong className="text-[#EF4444]">{impactedPreview.length}</strong>{' '}
                {lang === 'am' ? 'ተጎድተዋል' : 'impacted'} ·{' '}
                <strong className="text-[#10B981]">
                  {Math.max(0, schedule.length - impactedPreview.length)}
                </strong>{' '}
                {lang === 'am' ? 'ሳይነኩ ይቆያሉ' : 'will stay locked untouched'}
              </span>
            </div>
            {impactedPreview.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {impactedPreview.map((s) => (
                  <span
                    key={s.courseId}
                    className="font-mono rounded-lg border border-rose-200 bg-[#EFF4FD] px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:border-rose-800 dark:bg-[#111827] dark:text-rose-300"
                  >
                    {courseMap.get(s.courseId)?.code ?? s.courseId}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Last Repair Report */}
          {lastReport && (
            <div
              className={`rounded-xl border p-4 text-xs ${
                lastReport.solved
                  ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/30'
                  : 'border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/30'
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-semibold text-slate-900 dark:text-white">
                <span className="inline-flex items-center gap-1.5">
                  {lastReport.solved ? (
                    <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-[#F59E0B]" />
                  )}
                  {lang === 'am' ? 'የጥገና ውጤት' : 'Last Minimal-Disruption Repair Result'}
                </span>
                <span className="font-mono tabular-nums">
                  {lastReport.repairedDeltas.length} {t.wsRescheduledBadge.toLowerCase()} ·{' '}
                  {lastReport.untouchedCount} {lang === 'am' ? 'ያልተነኩ' : 'untouched'}
                </span>
              </div>
              {lastReport.reason && !lastReport.solved && (
                <p className="mt-1 text-amber-800 dark:text-amber-200">{lastReport.reason}</p>
              )}
              {lastReport.repairedDeltas.length > 0 && (
                <ul className="mt-2.5 space-y-1.5 text-slate-700 dark:text-slate-200">
                  {lastReport.repairedDeltas.map((d) => (
                    <li key={d.courseId} className="rounded-lg bg-[#EFF4FD]/90 px-2.5 py-1.5 dark:bg-[#111827]">
                      <span className="font-mono font-bold text-[#4F46E5] dark:text-[#6366F1]">
                        {d.courseCode}
                      </span>
                      : {d.previousTimeslotLabel} ({d.previousRooms.join(' + ')}) →{' '}
                      <strong className="text-[#10B981]">
                        {d.newTimeslotLabel} ({d.newRooms.join(' + ')})
                      </strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-[#C3D2EC] bg-[#E2EAF9] px-6 py-4 dark:border-slate-800 dark:bg-[#090D16]/70">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#B8C7E8] bg-[#EFF4FD] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-[#D7E2F7] cursor-pointer dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {t.repairCancelBtn}
          </button>
          <button
            type="button"
            disabled={isRepairing || !hasSelection}
            onClick={handleSubmit}
            className="inline-flex items-center gap-2 rounded-xl bg-[#EF4444] px-4 py-2 text-xs font-semibold text-white hover:bg-rose-600 disabled:opacity-50 cursor-pointer"
          >
            <Wrench className="h-3.5 w-3.5" />
            {isRepairing ? (lang === 'am' ? 'በማስተካከል ላይ...' : 'Repairing Schedule...') : t.repairRunBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
