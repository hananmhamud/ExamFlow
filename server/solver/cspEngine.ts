import { performance } from 'node:perf_hooks';
import type {
  BenchmarkPoint,
  BenchmarkReport,
  ConflictGraphEdge,
  ConflictGraphNode,
  ConflictMatrixData,
  ConflictViolation,
  Course,
  Enrollment,
  ExamPreference,
  Invigilator,
  InvigilatorWorkload,
  OutageRepairDelta,
  OutageRepairReport,
  Room,
  RoomAllocation,
  ScheduledExam,
  SolverMetrics,
  Student,
  TimeSlot,
  WellnessConfig,
} from '../../src/types/examflow.ts';

export interface ConflictStructures {
  courseStudents: Map<string, Set<string>>;
  adjacency: Map<string, Map<string, number>>;
  nodes: ConflictGraphNode[];
  edges: ConflictGraphEdge[];
  matrixData: ConflictMatrixData;
}

export const DEFAULT_WELLNESS_CONFIG: WellnessConfig = {
  avoidBackToBack: true,
  maxExamsPerDay: 2,
};

export function getExamAllocations(item: ScheduledExam): RoomAllocation[] {
  if (item.allocations && item.allocations.length > 0) {
    return item.allocations;
  }
  return [
    {
      roomId: item.roomId,
      assignedSeats: 0,
      studentRangeStart: 1,
      studentRangeEnd: 1,
      invigilatorId: item.invigilatorId,
    },
  ];
}

export function roomSatisfiesCourse(room: Room, course: Course): boolean {
  if (course.campus && course.campus !== 'ANY' && room.campus !== course.campus) return false;
  if (course.requiresGroundFloor && !room.isGroundFloor) return false;
  if (course.requiredRoomType !== 'ANY' && room.roomType !== course.requiredRoomType) return false;
  return true;
}

/**
 * Deterministic Anti-Cheating Seat Generator:
 * Interleaves students across different majors in round-robin order so neighbors
 * in adjacent seat numbers come from different majors whenever possible.
 */
function buildInterleavedSeatMap(slice: Student[]): Record<string, string> {
  if (slice.length === 0) return {};
  const byMajor = new Map<string, Student[]>();
  for (const stu of slice) {
    const arr = byMajor.get(stu.major) ?? [];
    arr.push(stu);
    byMajor.set(stu.major, arr);
  }
  const majorQueues = Array.from(byMajor.entries())
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .map(([, list]) => list);

  const interleaved: Student[] = [];
  let remaining = slice.length;
  let round = 0;
  while (remaining > 0) {
    for (const queue of majorQueues) {
      if (round < queue.length) {
        interleaved.push(queue[round]);
        remaining--;
      }
    }
    round++;
  }

  const seatsPerRow = 12;
  const seatMap: Record<string, string> = {};
  interleaved.forEach((stu, idx) => {
    const rowIdx = Math.floor(idx / seatsPerRow);
    const colNum = (idx % seatsPerRow) + 1;
    const rowLetter = String.fromCharCode(65 + (rowIdx % 26));
    const rowPrefix = rowIdx >= 26 ? `${Math.floor(rowIdx / 26)}${rowLetter}` : rowLetter;
    seatMap[stu.id] = `${rowPrefix}-${String(colNum).padStart(2, '0')}`;
  });
  return seatMap;
}

export function buildConflictStructures(
  courses: Course[],
  enrollments: Enrollment[],
): ConflictStructures {
  const courseStudents = new Map<string, Set<string>>();
  for (const c of courses) {
    courseStudents.set(c.id, new Set<string>());
  }

  for (const e of enrollments) {
    const set = courseStudents.get(e.courseId);
    if (set) {
      set.add(e.studentId);
    }
  }

  const adjacency = new Map<string, Map<string, number>>();
  for (const c of courses) {
    adjacency.set(c.id, new Map<string, number>());
  }

  const edges: ConflictGraphEdge[] = [];
  const n = courses.length;
  const matrix: number[][] = Array.from({ length: n }, () => Array<number>(n).fill(0));
  let maxWeight = 0;

  for (let i = 0; i < n; i++) {
    const c1 = courses[i];
    const s1 = courseStudents.get(c1.id)!;
    for (let j = i + 1; j < n; j++) {
      const c2 = courses[j];
      const s2 = courseStudents.get(c2.id)!;
      let shared = 0;
      if (s1.size <= s2.size) {
        for (const sid of s1) {
          if (s2.has(sid)) shared++;
        }
      } else {
        for (const sid of s2) {
          if (s1.has(sid)) shared++;
        }
      }
      if (shared > 0) {
        adjacency.get(c1.id)!.set(c2.id, shared);
        adjacency.get(c2.id)!.set(c1.id, shared);
        edges.push({ source: c1.id, target: c2.id, weight: shared });
        matrix[i][j] = shared;
        matrix[j][i] = shared;
        if (shared > maxWeight) maxWeight = shared;
      }
    }
  }

  const nodes: ConflictGraphNode[] = courses.map((c) => {
    const neighbors = adjacency.get(c.id)!;
    let totalSharedStudents = 0;
    for (const w of neighbors.values()) {
      totalSharedStudents += w;
    }
    return {
      courseId: c.id,
      code: c.code,
      title: c.title,
      department: c.department,
      enrolledCount: c.enrolledCount,
      degree: neighbors.size,
      totalSharedStudents,
    };
  });

  const matrixData: ConflictMatrixData = {
    courses: courses.map((c) => ({
      id: c.id,
      code: c.code,
      title: c.title,
      department: c.department,
    })),
    matrix,
    maxWeight,
  };

  return { courseStudents, adjacency, nodes, edges, matrixData };
}

function buildDaySlotOrder(timeslots: TimeSlot[]): Map<string, { date: string; orderInDay: number }> {
  const byDate = new Map<string, TimeSlot[]>();
  for (const t of timeslots) {
    const arr = byDate.get(t.date) ?? [];
    arr.push(t);
    byDate.set(t.date, arr);
  }
  const result = new Map<string, { date: string; orderInDay: number }>();
  for (const [date, list] of byDate.entries()) {
    const sorted = [...list].sort((a, b) => a.startTime.localeCompare(b.startTime));
    sorted.forEach((slot, idx) => {
      result.set(slot.id, { date, orderInDay: idx });
    });
  }
  return result;
}

export function evaluateStudentWellness(
  schedule: ScheduledExam[],
  timeslots: TimeSlot[],
  enrollments: Enrollment[],
  wellnessConfig: WellnessConfig = DEFAULT_WELLNESS_CONFIG,
): {
  backToBackStudentCount: number;
  overDailyLimitStudentCount: number;
  studentFatigueScore: number;
} {
  const slotDayOrder = buildDaySlotOrder(timeslots);
  const courseSlot = new Map<string, string>();
  for (const s of schedule) {
    courseSlot.set(s.courseId, s.timeslotId);
  }

  const studentDays = new Map<string, Map<string, number[]>>();
  for (const e of enrollments) {
    const slotId = courseSlot.get(e.courseId);
    if (!slotId) continue;
    const info = slotDayOrder.get(slotId);
    if (!info) continue;
    let dayMap = studentDays.get(e.studentId);
    if (!dayMap) {
      dayMap = new Map<string, number[]>();
      studentDays.set(e.studentId, dayMap);
    }
    const orders = dayMap.get(info.date) ?? [];
    orders.push(info.orderInDay);
    dayMap.set(info.date, orders);
  }

  let backToBackStudentCount = 0;
  let overDailyLimitStudentCount = 0;

  for (const dayMap of studentDays.values()) {
    for (const orders of dayMap.values()) {
      if (orders.length > wellnessConfig.maxExamsPerDay) {
        overDailyLimitStudentCount++;
      }
      if (orders.length >= 2) {
        const sorted = [...orders].sort((a, b) => a - b);
        for (let i = 1; i < sorted.length; i++) {
          if (sorted[i] - sorted[i - 1] === 1) {
            backToBackStudentCount++;
          }
        }
      }
    }
  }

  const studentFatigueScore = backToBackStudentCount * 2 + overDailyLimitStudentCount * 5;
  return {
    backToBackStudentCount,
    overDailyLimitStudentCount,
    studentFatigueScore,
  };
}

export function hydrateAllocationStudentRanges(
  schedule: ScheduledExam[],
  courses: Course[],
  rooms: Room[],
  students: Student[],
  enrollments: Enrollment[],
  invigilators: Invigilator[] = [],
): ScheduledExam[] {
  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const studentMap = new Map(students.map((s) => [s.id, s]));
  const invMap = new Map(invigilators.map((i) => [i.id, i]));

  const enrolledByCourse = new Map<string, Student[]>();
  for (const e of enrollments) {
    const stu = studentMap.get(e.studentId);
    if (!stu) continue;
    const list = enrolledByCourse.get(e.courseId) ?? [];
    list.push(stu);
    enrolledByCourse.set(e.courseId, list);
  }
  for (const list of enrolledByCourse.values()) {
    list.sort((a, b) => a.studentNumber.localeCompare(b.studentNumber));
  }

  return schedule.map((item) => {
    const course = courseMap.get(item.courseId);
    const enrolledList = enrolledByCourse.get(item.courseId) ?? [];
    const totalStudents = Math.max(course?.enrolledCount ?? 0, enrolledList.length);
    const rawAllocs = getExamAllocations(item);

    let cursor = 0;
    const hydratedAllocs: RoomAllocation[] = rawAllocs.map((alloc, idx) => {
      const room = roomMap.get(alloc.roomId);
      const cap = room?.capacity ?? alloc.assignedSeats ?? totalStudents;
      const isLast = idx === rawAllocs.length - 1;
      const remaining = Math.max(0, totalStudents - cursor);
      const take = isLast ? remaining : Math.min(cap, remaining);
      const startIdx = take > 0 ? cursor + 1 : cursor;
      const endIdx = cursor + take;
      const slice = enrolledList.slice(cursor, endIdx);
      cursor = endIdx;

      const invId = alloc.invigilatorId ?? (idx === 0 ? item.invigilatorId : undefined);
      const inv = invId ? invMap.get(invId) : undefined;
      const seatMap = buildInterleavedSeatMap(slice);

      return {
        roomId: alloc.roomId,
        assignedSeats: take,
        studentRangeStart: startIdx,
        studentRangeEnd: endIdx,
        studentNumberStart: slice[0]?.studentNumber,
        studentNumberEnd: slice[slice.length - 1]?.studentNumber,
        studentIds: slice.map((s) => s.id),
        seatMap,
        invigilatorId: invId,
        invigilatorName: inv?.fullName ?? alloc.invigilatorName,
      };
    });

    return {
      ...item,
      roomId: hydratedAllocs[0]?.roomId ?? item.roomId,
      invigilatorId: hydratedAllocs[0]?.invigilatorId ?? item.invigilatorId,
      allocations: hydratedAllocs,
    };
  });
}

export function validateSchedule(
  schedule: ScheduledExam[],
  courses: Course[],
  rooms: Room[],
  timeslots: TimeSlot[],
  enrollments: Enrollment[],
  invigilators: Invigilator[] = [],
  wellnessConfig: WellnessConfig = DEFAULT_WELLNESS_CONFIG,
): {
  violations: ConflictViolation[];
  roomUtilizationPct: number;
  totalSeatCapacityUsed: number;
  totalEnrolledSeats: number;
  backToBackStudentCount: number;
  overDailyLimitStudentCount: number;
  studentFatigueScore: number;
} {
  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const slotMap = new Map(timeslots.map((t) => [t.id, t]));
  const invMap = new Map(invigilators.map((i) => [i.id, i]));
  const { courseStudents, adjacency } = buildConflictStructures(courses, enrollments);

  const violations: ConflictViolation[] = [];
  const byTimeslot = new Map<string, ScheduledExam[]>();
  const byRoomSlot = new Map<string, Array<{ courseId: string }>>();
  const byInvSlot = new Map<string, Array<{ courseId: string; roomId: string }>>();
  const invShiftCount = new Map<string, number>();

  let totalSeatCapacityUsed = 0;
  let totalEnrolledSeats = 0;

  for (const item of schedule) {
    const course = courseMap.get(item.courseId);
    const slot = slotMap.get(item.timeslotId);
    if (!course || !slot) continue;

    const allocs = getExamAllocations(item);
    let combinedCap = 0;

    for (const alloc of allocs) {
      const room = roomMap.get(alloc.roomId);
      if (!room) continue;
      combinedCap += room.capacity;

      // Hard Constraint: Campus, room type & ground-floor accessibility
      if (course.campus && course.campus !== 'ANY' && room.campus !== course.campus) {
        violations.push({
          type: 'campus_mismatch',
          severity: 'error',
          courseIds: [course.id],
          timeslotId: item.timeslotId,
          roomId: room.id,
          message: `${course.code} belongs to ${course.campus} but was placed in ${room.name} (${room.campus}).`,
        });
      }
      if (course.requiredRoomType !== 'ANY' && room.roomType !== course.requiredRoomType) {
        violations.push({
          type: 'room_feature_mismatch',
          severity: 'error',
          courseIds: [course.id],
          timeslotId: item.timeslotId,
          roomId: room.id,
          message: `${course.code} requires ${course.requiredRoomType.replace('_', ' ')} but was placed in ${room.name} (${room.roomType.replace('_', ' ')}).`,
        });
      }
      if (course.requiresGroundFloor && !room.isGroundFloor) {
        violations.push({
          type: 'accessibility_mismatch',
          severity: 'error',
          courseIds: [course.id],
          timeslotId: item.timeslotId,
          roomId: room.id,
          message: `${course.code} requires ground-floor access, but ${room.name} is upper floor.`,
        });
      }

      const rsKey = `${item.timeslotId}::${room.id}`;
      const rsList = byRoomSlot.get(rsKey) ?? [];
      rsList.push({ courseId: course.id });
      byRoomSlot.set(rsKey, rsList);

      const invId = alloc.invigilatorId ?? (allocs.length === 1 ? item.invigilatorId : undefined);
      if (invId && invMap.has(invId)) {
        const isKey = `${item.timeslotId}::${invId}`;
        const isList = byInvSlot.get(isKey) ?? [];
        isList.push({ courseId: course.id, roomId: room.id });
        byInvSlot.set(isKey, isList);
        invShiftCount.set(invId, (invShiftCount.get(invId) ?? 0) + 1);
      }
    }

    totalSeatCapacityUsed += combinedCap;
    totalEnrolledSeats += course.enrolledCount;

    // Hard Constraint: Combined room capacity across split allocations
    if (course.enrolledCount > combinedCap) {
      violations.push({
        type: 'capacity_exceeded',
        severity: 'error',
        courseIds: [course.id],
        timeslotId: item.timeslotId,
        roomId: item.roomId,
        message: `${course.code} (${course.enrolledCount} students) exceeds allocated room capacity (${combinedCap}).`,
      });
    }

    const slotList = byTimeslot.get(item.timeslotId) ?? [];
    slotList.push(item);
    byTimeslot.set(item.timeslotId, slotList);
  }

  // Hard Constraint: Room double-booking
  for (const [key, items] of byRoomSlot.entries()) {
    if (items.length > 1) {
      const [timeslotId, roomId] = key.split('::');
      const room = roomMap.get(roomId);
      const codes = items.map((i) => courseMap.get(i.courseId)?.code ?? i.courseId);
      violations.push({
        type: 'room_double_booking',
        severity: 'error',
        courseIds: items.map((i) => i.courseId),
        timeslotId,
        roomId,
        message: `${room?.name ?? roomId} is double-booked with ${codes.join(', ')}.`,
      });
    }
  }

  // Hard Constraint: Invigilator double-booking & max shifts
  for (const [key, items] of byInvSlot.entries()) {
    if (items.length > 1) {
      const [timeslotId, invId] = key.split('::');
      const inv = invMap.get(invId);
      const codes = items.map((i) => courseMap.get(i.courseId)?.code ?? i.courseId);
      violations.push({
        type: 'invigilator_double_booking',
        severity: 'error',
        courseIds: items.map((i) => i.courseId),
        timeslotId,
        invigilatorId: invId,
        message: `Proctor ${inv?.fullName ?? invId} is double-booked in the same slot (${codes.join(', ')}).`,
      });
    }
  }
  for (const [invId, count] of invShiftCount.entries()) {
    const inv = invMap.get(invId);
    if (inv && count > inv.maxShifts) {
      violations.push({
        type: 'invigilator_overload',
        severity: 'error',
        courseIds: [],
        timeslotId: '',
        invigilatorId: invId,
        message: `Proctor ${inv.fullName} is assigned ${count} shifts (max ${inv.maxShifts}).`,
      });
    }
  }

  // Hard Constraint: Student conflicts
  for (const [timeslotId, items] of byTimeslot.entries()) {
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const c1 = items[i].courseId;
        const c2 = items[j].courseId;
        const sharedCount = adjacency.get(c1)?.get(c2) ?? 0;
        if (sharedCount > 0) {
          const s1 = courseStudents.get(c1) ?? new Set<string>();
          const s2 = courseStudents.get(c2) ?? new Set<string>();
          const sampleStudentIds: string[] = [];
          for (const sid of s1) {
            if (s2.has(sid)) {
              sampleStudentIds.push(sid);
              if (sampleStudentIds.length >= 5) break;
            }
          }
          const code1 = courseMap.get(c1)?.code ?? c1;
          const code2 = courseMap.get(c2)?.code ?? c2;
          violations.push({
            type: 'student_conflict',
            severity: 'error',
            courseIds: [c1, c2],
            timeslotId,
            affectedStudents: sharedCount,
            sampleStudentIds,
            message: `${code1} and ${code2} share ${sharedCount} student${sharedCount === 1 ? '' : 's'} in the same time slot.`,
          });
        }
      }
    }
  }

  // Hard Constraint: No student has back-to-back exams across different campuses on the same day
  const slotDayOrder = buildDaySlotOrder(timeslots);
  for (let i = 0; i < schedule.length; i++) {
    for (let j = i + 1; j < schedule.length; j++) {
      const a = schedule[i];
      const b = schedule[j];
      const c1 = courseMap.get(a.courseId);
      const c2 = courseMap.get(b.courseId);
      if (!c1 || !c2 || c1.campus === c2.campus) continue;
      const sharedCount = adjacency.get(c1.id)?.get(c2.id) ?? 0;
      if (sharedCount === 0) continue;
      const infoA = slotDayOrder.get(a.timeslotId);
      const infoB = slotDayOrder.get(b.timeslotId);
      if (infoA && infoB && infoA.date === infoB.date && Math.abs(infoA.orderInDay - infoB.orderInDay) === 1) {
        violations.push({
          type: 'cross_campus_conflict',
          severity: 'error',
          courseIds: [c1.id, c2.id],
          timeslotId: a.timeslotId,
          affectedStudents: sharedCount,
          message: `${c1.code} (${c1.campus}) and ${c2.code} (${c2.campus}) are back-to-back on ${infoA.date} for ${sharedCount} shared students.`,
        });
      }
    }
  }

  const roomUtilizationPct =
    totalSeatCapacityUsed > 0
      ? Math.round((totalEnrolledSeats / totalSeatCapacityUsed) * 1000) / 10
      : 0;

  const wellness = evaluateStudentWellness(schedule, timeslots, enrollments, wellnessConfig);

  return {
    violations,
    roomUtilizationPct,
    totalSeatCapacityUsed,
    totalEnrolledSeats,
    ...wellness,
  };
}

export function computeInvigilatorWorkloads(
  schedule: ScheduledExam[],
  invigilators: Invigilator[],
  courses: Course[],
  rooms: Room[],
  timeslots: TimeSlot[],
): InvigilatorWorkload[] {
  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const slotMap = new Map(timeslots.map((t) => [t.id, t]));
  const byInv = new Map<string, Array<{ courseCode: string; roomName: string; slotLabel: string }>>();

  for (const inv of invigilators) {
    byInv.set(inv.id, []);
  }

  for (const item of schedule) {
    const course = courseMap.get(item.courseId);
    const slot = slotMap.get(item.timeslotId);
    for (const alloc of getExamAllocations(item)) {
      const invId = alloc.invigilatorId ?? item.invigilatorId;
      if (!invId || !byInv.has(invId)) continue;
      const room = roomMap.get(alloc.roomId);
      byInv.get(invId)!.push({
        courseCode: course?.code ?? item.courseId,
        roomName: room?.name ?? alloc.roomId,
        slotLabel: slot?.label ?? item.timeslotId,
      });
    }
  }

  return invigilators
    .map((inv) => {
      const list = byInv.get(inv.id) ?? [];
      return {
        invigilator: inv,
        assignedShifts: list.length,
        courses: list,
      };
    })
    .sort((a, b) => b.assignedShifts - a.assignedShifts || a.invigilator.staffCode.localeCompare(b.invigilator.staffCode));
}

export interface OverriddenPreferenceUpdate {
  id: number;
  resolutionNote: string;
}

export interface SolveResult {
  schedule: ScheduledExam[];
  metrics: SolverMetrics;
  violations: ConflictViolation[];
  overriddenPreferences: OverriddenPreferenceUpdate[];
}

export function checkPreferenceCompatibility(
  pref: Pick<ExamPreference, 'courseId' | 'preferredTimeslotId' | 'preferredRoomId'>,
  courses: Course[],
  rooms: Room[],
  timeslots: TimeSlot[],
  enrollments: Enrollment[],
  currentSchedule: ScheduledExam[],
): { compatible: boolean; hints: string[] } {
  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const slotMap = new Map(timeslots.map((t) => [t.id, t]));
  const { adjacency } = buildConflictStructures(courses, enrollments);

  const course = courseMap.get(pref.courseId);
  const slot = slotMap.get(pref.preferredTimeslotId);
  const hints: string[] = [];

  if (!course || !slot) {
    return { compatible: false, hints: ['Course or time slot no longer exists.'] };
  }

  if (pref.preferredRoomId) {
    const room = roomMap.get(pref.preferredRoomId);
    if (!room) {
      hints.push('Selected room is unavailable.');
    } else {
      if (!roomSatisfiesCourse(room, course)) {
        if (course.campus && course.campus !== 'ANY' && room.campus !== course.campus) {
          hints.push(`${room.name} (${room.campus}) is on a different campus than ${course.code} (${course.campus}).`);
        }
        if (course.requiresGroundFloor && !room.isGroundFloor) {
          hints.push(`${room.name} is not on the ground floor (required by ${course.code}).`);
        }
        if (course.requiredRoomType !== 'ANY' && room.roomType !== course.requiredRoomType) {
          hints.push(`${room.name} is ${room.roomType.replace('_', ' ')}, but ${course.code} requires ${course.requiredRoomType.replace('_', ' ')}.`);
        }
      }
      if (room.capacity < course.enrolledCount) {
        const eligibleSum = rooms
          .filter((r) => roomSatisfiesCourse(r, course))
          .reduce((acc, r) => acc + r.capacity, 0);
        if (eligibleSum >= course.enrolledCount) {
          hints.push(
            `${room.name} (${room.capacity} seats) will require multi-room overflow splitting for ${course.code} (${course.enrolledCount} students).`,
          );
        } else {
          hints.push(
            `${room.name} (${room.capacity} seats) is smaller than ${course.code} enrollment (${course.enrolledCount}).`,
          );
        }
      }
      const occupant = currentSchedule.find(
        (s) =>
          s.timeslotId === pref.preferredTimeslotId &&
          s.courseId !== pref.courseId &&
          getExamAllocations(s).some((a) => a.roomId === pref.preferredRoomId),
      );
      if (occupant) {
        const occCourse = courseMap.get(occupant.courseId);
        hints.push(
          `${room.name} is currently assigned to ${occCourse?.code ?? occupant.courseId} in ${slot.label}.`,
        );
      }
    }
  } else {
    const eligibleSum = rooms
      .filter((r) => roomSatisfiesCourse(r, course))
      .reduce((acc, r) => acc + r.capacity, 0);
    if (eligibleSum < course.enrolledCount) {
      hints.push(`Not enough compatible room capacity (${eligibleSum}) for ${course.enrolledCount} students.`);
    }
  }

  const neighbors = adjacency.get(course.id);
  if (neighbors) {
    const overlappingCourses: string[] = [];
    let totalShared = 0;
    for (const s of currentSchedule) {
      if (s.timeslotId === pref.preferredTimeslotId && s.courseId !== course.id) {
        const shared = neighbors.get(s.courseId) ?? 0;
        if (shared > 0) {
          totalShared += shared;
          const other = courseMap.get(s.courseId);
          overlappingCourses.push(`${other?.code ?? s.courseId} (${shared})`);
        }
      }
    }
    if (overlappingCourses.length > 0) {
      hints.push(
        `Student overlap (${totalShared} shared) with ${overlappingCourses.slice(0, 3).join(', ')} in this slot.`,
      );
    }
  }

  return { compatible: hints.length === 0, hints };
}

function selectRoomsForCourse(
  course: Course,
  occupiedRooms: Set<string>,
  allRooms: Room[],
  preferredRoomId?: string | null,
): Array<{ room: Room; assignedSeats: number }> | null {
  const eligible = allRooms.filter((r) => !occupiedRooms.has(r.id) && roomSatisfiesCourse(r, course));
  if (eligible.length === 0) return null;

  // 1. Check if preferredRoomId alone fits
  if (preferredRoomId) {
    const prefRoom = eligible.find((r) => r.id === preferredRoomId);
    if (prefRoom && prefRoom.capacity >= course.enrolledCount) {
      return [{ room: prefRoom, assignedSeats: course.enrolledCount }];
    }
  }

  // 2. Single-room Best-Fit (smallest eligible room >= enrolledCount)
  const singleFits = eligible
    .filter((r) => r.capacity >= course.enrolledCount)
    .sort((a, b) => a.capacity - b.capacity);
  if (singleFits.length > 0) {
    return [{ room: singleFits[0], assignedSeats: course.enrolledCount }];
  }

  // 3. Multi-Room Splitting (overflow handling when course > largest single compatible room)
  const totalAvailableCap = eligible.reduce((acc, r) => acc + r.capacity, 0);
  if (totalAvailableCap < course.enrolledCount) return null;

  const chosenRooms: Room[] = [];
  const pool = [...eligible];
  let remaining = course.enrolledCount;

  if (preferredRoomId) {
    const pIdx = pool.findIndex((r) => r.id === preferredRoomId);
    if (pIdx >= 0) {
      const pr = pool.splice(pIdx, 1)[0];
      chosenRooms.push(pr);
      remaining -= pr.capacity;
    }
  }

  while (remaining > 0 && pool.length > 0) {
    const bestFinishers = pool.filter((r) => r.capacity >= remaining).sort((a, b) => a.capacity - b.capacity);
    if (bestFinishers.length > 0) {
      const pick = bestFinishers[0];
      chosenRooms.push(pick);
      remaining -= pick.capacity;
      break;
    }
    pool.sort((a, b) => b.capacity - a.capacity);
    const largest = pool.shift()!;
    chosenRooms.push(largest);
    remaining -= largest.capacity;
  }

  if (remaining > 0) return null;

  // Partition student seats across chosenRooms
  let left = course.enrolledCount;
  return chosenRooms.map((room, idx) => {
    const seats = idx === chosenRooms.length - 1 ? left : Math.min(room.capacity, left);
    left -= seats;
    return { room, assignedSeats: seats };
  });
}

export function solveScheduleCSP(
  courses: Course[],
  rooms: Room[],
  timeslots: TimeSlot[],
  enrollments: Enrollment[],
  pinnedAssignments: ScheduledExam[] = [],
  options: {
    maxNodes?: number;
    approvedPreferences?: ExamPreference[];
    invigilators?: Invigilator[];
    students?: Student[];
    wellnessConfig?: WellnessConfig;
    preferredSlotBonusByCourse?: Map<string, string>;
    markRepairedCourseIds?: Set<string>;
  } = {},
): SolveResult {
  const start = performance.now();
  const maxNodes = options.maxNodes ?? 250_000;
  const wellnessConfig = options.wellnessConfig ?? DEFAULT_WELLNESS_CONFIG;
  const invigilators = options.invigilators ?? [];
  const students = options.students ?? [];

  const approvedPreferences = (options.approvedPreferences ?? []).filter(
    (p) => p.status === 'APPROVED' || p.status === 'CONFLICT_OVERRIDDEN',
  );
  const prefByCourse = new Map<string, ExamPreference>();
  for (const p of approvedPreferences) {
    if (!prefByCourse.has(p.courseId)) {
      prefByCourse.set(p.courseId, p);
    }
  }

  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const slotMap = new Map(timeslots.map((t) => [t.id, t]));
  const slotDayOrder = buildDaySlotOrder(timeslots);
  const { adjacency } = buildConflictStructures(courses, enrollments);

  // Filter valid pinned assignments
  const validPinned = pinnedAssignments.filter((p) => {
    if (!p.isPinned || !courseMap.has(p.courseId) || !slotMap.has(p.timeslotId)) return false;
    const allocs = getExamAllocations(p);
    return allocs.every((a) => roomMap.has(a.roomId));
  });

  // Validate pinned assignments against each other first
  const pinnedCheck = validateSchedule(
    validPinned,
    courses,
    rooms,
    timeslots,
    enrollments,
    invigilators,
    wellnessConfig,
  );
  if (pinnedCheck.violations.length > 0) {
    const solveTimeMs = Math.round((performance.now() - start) * 100) / 100;
    return {
      schedule: validPinned,
      violations: pinnedCheck.violations,
      overriddenPreferences: [],
      metrics: {
        solveTimeMs,
        backtracks: 0,
        nodesVisited: 0,
        prunedCount: 0,
        roomUtilizationPct: pinnedCheck.roomUtilizationPct,
        totalSeatCapacityUsed: pinnedCheck.totalSeatCapacityUsed,
        totalEnrolledSeats: pinnedCheck.totalEnrolledSeats,
        conflictCount: pinnedCheck.violations.length,
        scheduledCount: validPinned.length,
        totalCourses: courses.length,
        solved: false,
        failureReason: `Pinned exams contain conflicts: ${pinnedCheck.violations[0].message}`,
        preferencesHonoredPct: 0,
        preferencesHonoredCount: 0,
        approvedPreferencesCount: approvedPreferences.length,
        backToBackStudentCount: pinnedCheck.backToBackStudentCount,
        overDailyLimitStudentCount: pinnedCheck.overDailyLimitStudentCount,
        studentFatigueScore: pinnedCheck.studentFatigueScore,
        splitCoursesCount: validPinned.filter((s) => getExamAllocations(s).length > 1).length,
        assignedInvigilatorsCount: 0,
      },
    };
  }

  const assigned = new Map<string, ScheduledExam>();
  const usedRoomSlot = new Map<string, Set<string>>();
  const usedInvSlot = new Map<string, Set<string>>();
  const invShiftCounts = new Map<string, number>();

  for (const t of timeslots) {
    usedRoomSlot.set(t.id, new Set<string>());
    usedInvSlot.set(t.id, new Set<string>());
  }
  for (const inv of invigilators) {
    invShiftCounts.set(inv.id, 0);
  }

  for (const p of validPinned) {
    const allocs = getExamAllocations(p);
    assigned.set(p.courseId, { ...p, isPinned: true, allocations: allocs });
    for (const a of allocs) {
      usedRoomSlot.get(p.timeslotId)!.add(a.roomId);
      const invId = a.invigilatorId ?? (allocs.length === 1 ? p.invigilatorId : undefined);
      if (invId && invShiftCounts.has(invId)) {
        usedInvSlot.get(p.timeslotId)!.add(invId);
        invShiftCounts.set(invId, (invShiftCounts.get(invId) ?? 0) + 1);
      }
    }
  }

  const unassignedCourses = courses.filter((c) => !assigned.has(c.id));

  // Helper to assign missing invigilators fairly
  function pickInvigilatorsForRooms(slotId: string, count: number, department: string): Invigilator[] | null {
    if (invigilators.length === 0) return [];
    const busyInSlot = usedInvSlot.get(slotId)!;
    const eligible = invigilators.filter(
      (inv) => !busyInSlot.has(inv.id) && (invShiftCounts.get(inv.id) ?? 0) < inv.maxShifts,
    );
    if (eligible.length < count) return null;

    // Fairness Balancer: lowest shift count first, then matching department
    eligible.sort((a, b) => {
      const loadDiff = (invShiftCounts.get(a.id) ?? 0) - (invShiftCounts.get(b.id) ?? 0);
      if (loadDiff !== 0) return loadDiff;
      const aDept = a.department === department ? 0 : 1;
      const bDept = b.department === department ? 0 : 1;
      return aDept - bDept;
    });
    return eligible.slice(0, count);
  }

  // Ensure pinned courses without invigilators receive one if invigilators exist
  if (invigilators.length > 0) {
    for (const p of assigned.values()) {
      const course = courseMap.get(p.courseId)!;
      const allocs = getExamAllocations(p);
      for (const alloc of allocs) {
        if (!alloc.invigilatorId) {
          const picked = pickInvigilatorsForRooms(p.timeslotId, 1, course.department);
          if (picked && picked.length > 0) {
            alloc.invigilatorId = picked[0].id;
            alloc.invigilatorName = picked[0].fullName;
            usedInvSlot.get(p.timeslotId)!.add(picked[0].id);
            invShiftCounts.set(picked[0].id, (invShiftCounts.get(picked[0].id) ?? 0) + 1);
            if (!p.invigilatorId) p.invigilatorId = picked[0].id;
          }
        }
      }
    }
  }

  // Map (date::orderInDay) -> slotIds for fast cross-campus back-to-back checking
  const slotByDateOrder = new Map<string, string[]>();
  for (const [sid, info] of slotDayOrder.entries()) {
    const key = `${info.date}::${info.orderInDay}`;
    const arr = slotByDateOrder.get(key) ?? [];
    arr.push(sid);
    slotByDateOrder.set(key, arr);
  }

  function getAdjacentSlotIds(slotId: string): string[] {
    const info = slotDayOrder.get(slotId);
    if (!info) return [];
    const prev = slotByDateOrder.get(`${info.date}::${info.orderInDay - 1}`) ?? [];
    const next = slotByDateOrder.get(`${info.date}::${info.orderInDay + 1}`) ?? [];
    return [...prev, ...next];
  }

  // Initialize Domains (timeslotId feasible with room features, campus, accessibility, split capacity, & pinned conflicts)
  const domains = new Map<string, Set<string>>();
  for (const c of unassignedCourses) {
    const validSlots = new Set<string>();
    const neighbors = adjacency.get(c.id)!;

    for (const slot of timeslots) {
      let hasPinnedConflict = false;
      const slotInfo = slotDayOrder.get(slot.id);
      for (const [cid, pAssign] of assigned.entries()) {
        if (!neighbors.has(cid)) continue;
        if (pAssign.timeslotId === slot.id) {
          hasPinnedConflict = true;
          break;
        }
        const otherCourse = courseMap.get(cid);
        const pInfo = slotDayOrder.get(pAssign.timeslotId);
        if (
          otherCourse &&
          c.campus !== otherCourse.campus &&
          slotInfo &&
          pInfo &&
          slotInfo.date === pInfo.date &&
          Math.abs(slotInfo.orderInDay - pInfo.orderInDay) === 1
        ) {
          hasPinnedConflict = true;
          break;
        }
      }
      if (hasPinnedConflict) continue;

      const occupied = usedRoomSlot.get(slot.id)!;
      const roomChoice = selectRoomsForCourse(c, occupied, rooms);
      if (roomChoice) {
        validSlots.add(slot.id);
      }
    }
    domains.set(c.id, validSlots);
  }

  let backtracks = 0;
  let nodesVisited = 0;
  let prunedCount = 0;
  let aborted = false;

  // Check if any course starts with empty domain
  for (const c of unassignedCourses) {
    if ((domains.get(c.id)?.size ?? 0) === 0) {
      const solveTimeMs = Math.round((performance.now() - start) * 100) / 100;
      const partial = Array.from(assigned.values());
      const v = validateSchedule(partial, courses, rooms, timeslots, enrollments, invigilators, wellnessConfig);
      return {
        schedule: partial,
        violations: v.violations,
        overriddenPreferences: [],
        metrics: {
          solveTimeMs,
          backtracks: 0,
          nodesVisited: 1,
          prunedCount: 0,
          roomUtilizationPct: v.roomUtilizationPct,
          totalSeatCapacityUsed: v.totalSeatCapacityUsed,
          totalEnrolledSeats: v.totalEnrolledSeats,
          conflictCount: v.violations.length,
          scheduledCount: partial.length,
          totalCourses: courses.length,
          solved: false,
          failureReason: `No valid compatible room/time slot available for ${c.code} (${c.enrolledCount} students${c.requiredRoomType !== 'ANY' ? `, requires ${c.requiredRoomType}` : ''}${c.requiresGroundFloor ? ', ground floor' : ''}).`,
          preferencesHonoredPct: 0,
          preferencesHonoredCount: 0,
          approvedPreferencesCount: approvedPreferences.length,
          backToBackStudentCount: v.backToBackStudentCount,
          overDailyLimitStudentCount: v.overDailyLimitStudentCount,
          studentFatigueScore: v.studentFatigueScore,
          splitCoursesCount: partial.filter((s) => getExamAllocations(s).length > 1).length,
          assignedInvigilatorsCount: 0,
        },
      };
    }
  }

  function pickNextVariableMRV(): Course | null {
    let bestCourse: Course | null = null;
    let bestDomainSize = Infinity;
    let bestDegree = -1;

    for (const c of unassignedCourses) {
      if (assigned.has(c.id)) continue;
      const domSize = domains.get(c.id)!.size;

      let dynamicDegree = 0;
      const neighbors = adjacency.get(c.id)!;
      for (const nbId of neighbors.keys()) {
        if (!assigned.has(nbId)) dynamicDegree++;
      }

      const hasPref = prefByCourse.has(c.id);
      const bestHasPref = bestCourse !== null && prefByCourse.has(bestCourse.id);

      if (
        domSize < bestDomainSize ||
        (domSize === bestDomainSize && hasPref && !bestHasPref) ||
        (domSize === bestDomainSize && hasPref === bestHasPref && dynamicDegree > bestDegree) ||
        (domSize === bestDomainSize &&
          hasPref === bestHasPref &&
          dynamicDegree === bestDegree &&
          bestCourse !== null &&
          c.enrolledCount > bestCourse.enrolledCount)
      ) {
        bestCourse = c;
        bestDomainSize = domSize;
        bestDegree = dynamicDegree;
      }
    }
    return bestCourse;
  }

  function computeWellnessPenalty(course: Course, slotId: string): number {
    const info = slotDayOrder.get(slotId);
    if (!info) return 0;
    const neighbors = adjacency.get(course.id)!;
    let penalty = 0;
    let sharedSameDayCount = 0;

    for (const [otherId, shared] of neighbors.entries()) {
      const otherAssign = assigned.get(otherId);
      if (!otherAssign) continue;
      const otherInfo = slotDayOrder.get(otherAssign.timeslotId);
      if (!otherInfo || otherInfo.date !== info.date) continue;

      sharedSameDayCount++;
      const gap = Math.abs(otherInfo.orderInDay - info.orderInDay);
      if (wellnessConfig.avoidBackToBack && gap === 1) {
        penalty += shared * 45;
      }
    }

    if (sharedSameDayCount >= wellnessConfig.maxExamsPerDay) {
      penalty += sharedSameDayCount * 240;
    }
    return penalty;
  }

  function backtrack(): boolean {
    if (assigned.size === courses.length) {
      return true;
    }
    if (nodesVisited >= maxNodes) {
      aborted = true;
      return false;
    }

    const course = pickNextVariableMRV();
    if (!course) return true;

    const currentDomain = Array.from(domains.get(course.id)!);
    if (currentDomain.length === 0) {
      backtracks++;
      return false;
    }

    const neighbors = adjacency.get(course.id)!;
    const pref = prefByCourse.get(course.id);
    const repairPreferredSlotId = options.preferredSlotBonusByCourse?.get(course.id);

    const candidates: Array<{
      slotId: string;
      roomSplit: Array<{ room: Room; assignedSeats: number }>;
      impact: number;
    }> = [];

    for (const slotId of currentDomain) {
      const occupied = usedRoomSlot.get(slotId)!;

      let lcvImpact = 0;
      for (const nbId of neighbors.keys()) {
        if (!assigned.has(nbId) && domains.get(nbId)!.has(slotId)) {
          lcvImpact += 100;
        }
      }
      const wellnessPenalty = computeWellnessPenalty(course, slotId);
      const repairBonus = repairPreferredSlotId === slotId ? -450_000 : 0;

      // Candidate with preference room if applicable
      const usePrefRoom = pref && pref.preferredTimeslotId === slotId ? pref.preferredRoomId : null;
      const roomSplit = selectRoomsForCourse(course, occupied, rooms, usePrefRoom);
      if (!roomSplit) continue;

      // Ensure invigilators exist in this slot for all rooms in roomSplit
      if (invigilators.length > 0) {
        const pickedProctors = pickInvigilatorsForRooms(slotId, roomSplit.length, course.department);
        if (!pickedProctors) continue;
      }

      const totalCap = roomSplit.reduce((acc, x) => acc + x.room.capacity, 0);
      const waste = totalCap - course.enrolledCount;
      const splitPenalty = (roomSplit.length - 1) * 500;
      const prefBonus = pref && pref.preferredTimeslotId === slotId ? -1_000_000 : 0;

      candidates.push({
        slotId,
        roomSplit,
        impact: prefBonus + repairBonus + lcvImpact + wellnessPenalty + waste + splitPenalty,
      });

      // If preferred room failed to yield single fit, also allow best-fit without preferred room
      if (usePrefRoom) {
        const altSplit = selectRoomsForCourse(course, occupied, rooms, null);
        if (
          altSplit &&
          altSplit.map((x) => x.room.id).join(',') !== roomSplit.map((x) => x.room.id).join(',')
        ) {
          const proctorsOk =
            invigilators.length === 0 ||
            Boolean(pickInvigilatorsForRooms(slotId, altSplit.length, course.department));
          if (proctorsOk) {
            const altCap = altSplit.reduce((acc, x) => acc + x.room.capacity, 0);
            candidates.push({
              slotId,
              roomSplit: altSplit,
              impact:
                repairBonus +
                lcvImpact +
                wellnessPenalty +
                (altCap - course.enrolledCount) +
                (altSplit.length - 1) * 500,
            });
          }
        }
      }
    }

    candidates.sort((a, b) => a.impact - b.impact);

    let degreeScore = 0;
    for (const nbId of neighbors.keys()) {
      if (!assigned.has(nbId)) degreeScore++;
    }

    for (const { slotId, roomSplit } of candidates) {
      nodesVisited++;
      if (nodesVisited >= maxNodes) {
        aborted = true;
        return false;
      }

      const proctors = pickInvigilatorsForRooms(slotId, roomSplit.length, course.department);
      if (!proctors) continue;

      let cursor = 1;
      const allocs: RoomAllocation[] = roomSplit.map((part, idx) => {
        const startIdx = cursor;
        const endIdx = cursor + part.assignedSeats - 1;
        cursor = endIdx + 1;
        const inv = proctors[idx];
        return {
          roomId: part.room.id,
          assignedSeats: part.assignedSeats,
          studentRangeStart: startIdx,
          studentRangeEnd: endIdx,
          invigilatorId: inv?.id,
          invigilatorName: inv?.fullName,
        };
      });

      const totalCap = roomSplit.reduce((acc, x) => acc + x.room.capacity, 0);
      const wasRepaired = options.markRepairedCourseIds?.has(course.id) ?? false;

      assigned.set(course.id, {
        courseId: course.id,
        timeslotId: slotId,
        roomId: allocs[0].roomId,
        allocations: allocs,
        invigilatorId: allocs[0].invigilatorId,
        isPinned: false,
        assignedBy: wasRepaired ? 'repair' : 'csp_solver',
        wasRepaired: wasRepaired || undefined,
        mrvDomainSize: currentDomain.length,
        degreeScore,
        roomWaste: totalCap - course.enrolledCount,
      });

      const occRooms = usedRoomSlot.get(slotId)!;
      const occInvs = usedInvSlot.get(slotId)!;
      for (const a of allocs) {
        occRooms.add(a.roomId);
        if (a.invigilatorId) {
          occInvs.add(a.invigilatorId);
          invShiftCounts.set(a.invigilatorId, (invShiftCounts.get(a.invigilatorId) ?? 0) + 1);
        }
      }

      // Forward Checking: prune slotId (and adjacent same-day slots across different campuses) from unassigned conflicting neighbors
      const trail: Array<{ courseId: string; slotId: string }> = [];
      let wipeout = false;
      const adjSlots = getAdjacentSlotIds(slotId);

      for (const nbId of neighbors.keys()) {
        if (assigned.has(nbId)) continue;
        const nbDomain = domains.get(nbId)!;
        if (nbDomain.has(slotId)) {
          nbDomain.delete(slotId);
          trail.push({ courseId: nbId, slotId });
          prunedCount++;
          if (nbDomain.size === 0) {
            wipeout = true;
            break;
          }
        }
        const nbCourse = courseMap.get(nbId);
        if (nbCourse && nbCourse.campus !== course.campus) {
          for (const adjId of adjSlots) {
            if (nbDomain.has(adjId)) {
              nbDomain.delete(adjId);
              trail.push({ courseId: nbId, slotId: adjId });
              prunedCount++;
              if (nbDomain.size === 0) {
                wipeout = true;
                break;
              }
            }
          }
          if (wipeout) break;
        }
      }

      // Forward check room availability for single-slot neighbors in same slotId
      if (!wipeout) {
        for (const u of unassignedCourses) {
          if (assigned.has(u.id)) continue;
          const uDom = domains.get(u.id)!;
          if (uDom.size === 1 && uDom.has(slotId)) {
            if (!selectRoomsForCourse(u, occRooms, rooms)) {
              wipeout = true;
              break;
            }
          }
        }
      }

      if (!wipeout && backtrack()) {
        return true;
      }

      // Undo assignment & restore pruned domains
      for (const item of trail) {
        domains.get(item.courseId)!.add(item.slotId);
      }
      for (const a of allocs) {
        occRooms.delete(a.roomId);
        if (a.invigilatorId) {
          occInvs.delete(a.invigilatorId);
          invShiftCounts.set(a.invigilatorId, Math.max(0, (invShiftCounts.get(a.invigilatorId) ?? 1) - 1));
        }
      }
      assigned.delete(course.id);

      if (aborted) return false;
      backtracks++;
    }

    return false;
  }

  const solved = backtrack();
  const solveTimeMs = Math.round((performance.now() - start) * 100) / 100;

  let finalSchedule = courses
    .map((c) => assigned.get(c.id))
    .filter((s): s is ScheduledExam => s !== undefined);

  if (students.length > 0) {
    finalSchedule = hydrateAllocationStudentRanges(
      finalSchedule,
      courses,
      rooms,
      students,
      enrollments,
      invigilators,
    );
  }

  // Evaluate approved preferences against solved schedule
  const overriddenPreferences: OverriddenPreferenceUpdate[] = [];
  let honoredCount = 0;

  for (const pref of approvedPreferences) {
    const finalAssign = finalSchedule.find((s) => s.courseId === pref.courseId);
    const course = courseMap.get(pref.courseId);
    const prefSlot = slotMap.get(pref.preferredTimeslotId);
    const prefRoom = pref.preferredRoomId ? roomMap.get(pref.preferredRoomId) : null;

    if (!finalAssign || !course) continue;

    const allocs = getExamAllocations(finalAssign);
    const slotMatches = finalAssign.timeslotId === pref.preferredTimeslotId;
    const roomMatches =
      !pref.preferredRoomId || allocs.some((a) => a.roomId === pref.preferredRoomId);

    if (slotMatches && roomMatches) {
      finalAssign.matchedPreferenceId = pref.id;
      finalAssign.matchedPreferenceBy = `${pref.requesterName} (${pref.requesterRole})`;
      honoredCount++;
    } else {
      const actualSlot = slotMap.get(finalAssign.timeslotId);
      const actualRoomNames = allocs
        .map((a) => roomMap.get(a.roomId)?.name ?? a.roomId)
        .join(' + ');
      let resolutionNote = `Moved to ${actualSlot?.label ?? finalAssign.timeslotId} (${actualRoomNames}) to maintain 0 conflicts.`;

      if (finalAssign.isPinned) {
        resolutionNote = `Course was locked to ${actualSlot?.label ?? finalAssign.timeslotId} by coordinator.`;
      } else if (prefRoom && !roomSatisfiesCourse(prefRoom, course)) {
        resolutionNote = `Requested room ${prefRoom.name} does not meet ${course.code} room/accessibility requirements; placed in ${actualRoomNames}.`;
      } else if (prefRoom && prefRoom.capacity < course.enrolledCount && allocs.length === 1) {
        resolutionNote = `Requested room ${prefRoom.name} (${prefRoom.capacity} seats) is too small for ${course.enrolledCount} students; placed in ${actualRoomNames}.`;
      } else if (!slotMatches && prefSlot) {
        resolutionNote = `Preferred slot ${prefSlot.label} conflicted with shared student enrollments or room availability; placed in ${actualSlot?.label ?? finalAssign.timeslotId}.`;
      } else if (slotMatches && prefRoom && !roomMatches) {
        resolutionNote = `Requested room ${prefRoom.name} was already occupied in ${prefSlot?.label ?? ''}; assigned ${actualRoomNames}.`;
      }

      overriddenPreferences.push({ id: pref.id, resolutionNote });
    }
  }

  const preferencesHonoredPct =
    approvedPreferences.length > 0
      ? Math.round((honoredCount / approvedPreferences.length) * 1000) / 10
      : 100;

  const check = validateSchedule(
    finalSchedule,
    courses,
    rooms,
    timeslots,
    enrollments,
    invigilators,
    wellnessConfig,
  );

  const usedInvSet = new Set<string>();
  for (const s of finalSchedule) {
    for (const a of getExamAllocations(s)) {
      if (a.invigilatorId) usedInvSet.add(a.invigilatorId);
    }
  }

  return {
    schedule: finalSchedule,
    violations: check.violations,
    overriddenPreferences,
    metrics: {
      solveTimeMs,
      backtracks,
      nodesVisited,
      prunedCount,
      roomUtilizationPct: check.roomUtilizationPct,
      totalSeatCapacityUsed: check.totalSeatCapacityUsed,
      totalEnrolledSeats: check.totalEnrolledSeats,
      conflictCount: check.violations.length,
      scheduledCount: finalSchedule.length,
      totalCourses: courses.length,
      solved: solved && check.violations.length === 0,
      failureReason: solved
        ? undefined
        : aborted
          ? 'Search limit reached without finding a conflict-free timetable. Try adding another time slot or room.'
          : 'No conflict-free timetable satisfies all constraints. Consider adding compatible rooms or time slots.',
      preferencesHonoredPct,
      preferencesHonoredCount: honoredCount,
      approvedPreferencesCount: approvedPreferences.length,
      backToBackStudentCount: check.backToBackStudentCount,
      overDailyLimitStudentCount: check.overDailyLimitStudentCount,
      studentFatigueScore: check.studentFatigueScore,
      splitCoursesCount: finalSchedule.filter((s) => getExamAllocations(s).length > 1).length,
      assignedInvigilatorsCount: usedInvSet.size,
    },
  };
}

export function repairScheduleOutage(
  currentSchedule: ScheduledExam[],
  courses: Course[],
  rooms: Room[],
  timeslots: TimeSlot[],
  enrollments: Enrollment[],
  options: {
    unavailableRoomIds: string[];
    unavailableBuildings?: string[];
    unavailableTimeslotIds: string[];
    invigilators?: Invigilator[];
    students?: Student[];
    approvedPreferences?: ExamPreference[];
    wellnessConfig?: WellnessConfig;
    outageReason?: string;
  },
): {
  solveResult: SolveResult;
  report: OutageRepairReport;
} {
  const badBuildings = new Set(options.unavailableBuildings ?? []);
  const badRoomSet = new Set([
    ...options.unavailableRoomIds,
    ...rooms.filter((r) => badBuildings.has(r.building)).map((r) => r.id),
  ]);
  const badSlotSet = new Set(options.unavailableTimeslotIds);
  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const slotMap = new Map(timeslots.map((t) => [t.id, t]));

  const activeRooms = rooms.filter((r) => !badRoomSet.has(r.id));
  const activeSlots = timeslots.filter((t) => !badSlotSet.has(t.id));

  const impactedIds = new Set<string>();
  const oldByCourse = new Map<string, ScheduledExam>();
  const preferredSlotOverride = new Map<string, string>();

  for (const item of currentSchedule) {
    oldByCourse.set(item.courseId, item);
    const allocs = getExamAllocations(item);
    const slotOut = badSlotSet.has(item.timeslotId);
    const roomOut = allocs.some((a) => badRoomSet.has(a.roomId));

    if (slotOut || roomOut) {
      impactedIds.add(item.courseId);
      if (!slotOut) {
        // Keep the same exam window if only a room went down
        preferredSlotOverride.set(item.courseId, item.timeslotId);
      }
    }
  }

  // Also include unscheduled courses if any
  for (const c of courses) {
    if (!oldByCourse.has(c.id)) {
      impactedIds.add(c.id);
    }
  }

  if (impactedIds.size === 0) {
    const cleanSchedule = currentSchedule.map((s) => ({ ...s, wasRepaired: false }));
    const v = validateSchedule(
      cleanSchedule,
      courses,
      rooms,
      timeslots,
      enrollments,
      options.invigilators ?? [],
      options.wellnessConfig ?? DEFAULT_WELLNESS_CONFIG,
    );
    return {
      solveResult: {
        schedule: cleanSchedule,
        violations: v.violations,
        overriddenPreferences: [],
        metrics: {
          solveTimeMs: 0,
          backtracks: 0,
          nodesVisited: 0,
          prunedCount: 0,
          roomUtilizationPct: v.roomUtilizationPct,
          totalSeatCapacityUsed: v.totalSeatCapacityUsed,
          totalEnrolledSeats: v.totalEnrolledSeats,
          conflictCount: v.violations.length,
          scheduledCount: cleanSchedule.length,
          totalCourses: courses.length,
          solved: v.violations.length === 0,
          preferencesHonoredPct: 100,
          preferencesHonoredCount: 0,
          approvedPreferencesCount: 0,
          backToBackStudentCount: v.backToBackStudentCount,
          overDailyLimitStudentCount: v.overDailyLimitStudentCount,
          studentFatigueScore: v.studentFatigueScore,
          splitCoursesCount: cleanSchedule.filter((s) => getExamAllocations(s).length > 1).length,
          assignedInvigilatorsCount: 0,
        },
      },
      report: {
        unavailableRoomIds: options.unavailableRoomIds,
        unavailableTimeslotIds: options.unavailableTimeslotIds,
        impactedCourseIds: [],
        untouchedCount: currentSchedule.length,
        repairedDeltas: [],
        solved: true,
        reason: 'No scheduled exams were affected by the selected outage.',
      },
    };
  }

  // Pass 1: Keep all unaffected courses strictly locked in place
  const lockedUnaffected: ScheduledExam[] = currentSchedule
    .filter((s) => !impactedIds.has(s.courseId))
    .map((s) => ({
      ...s,
      isPinned: true,
      wasRepaired: false,
    }));

  let solveResult = solveScheduleCSP(
    courses,
    activeRooms,
    activeSlots,
    enrollments,
    lockedUnaffected,
    {
      approvedPreferences: options.approvedPreferences,
      invigilators: options.invigilators,
      students: options.students,
      wellnessConfig: options.wellnessConfig,
      preferredSlotBonusByCourse: preferredSlotOverride,
      markRepairedCourseIds: impactedIds,
    },
  );

  // Pass 2: If strict lock failed, relax only unpinned neighbors in the same department/adjacent graph
  if (!solveResult.metrics.solved) {
    const { adjacency } = buildConflictStructures(courses, enrollments);
    const relaxSet = new Set<string>(impactedIds);
    for (const impId of impactedIds) {
      for (const nbId of adjacency.get(impId)?.keys() ?? []) {
        const prev = oldByCourse.get(nbId);
        if (prev && !prev.isPinned) {
          relaxSet.add(nbId);
        }
      }
    }

    const minimalLocked = currentSchedule
      .filter((s) => !relaxSet.has(s.courseId))
      .map((s) => ({ ...s, isPinned: true, wasRepaired: false }));

    solveResult = solveScheduleCSP(
      courses,
      activeRooms,
      activeSlots,
      enrollments,
      minimalLocked,
      {
        approvedPreferences: options.approvedPreferences,
        invigilators: options.invigilators,
        students: options.students,
        wellnessConfig: options.wellnessConfig,
        preferredSlotBonusByCourse: preferredSlotOverride,
        markRepairedCourseIds: relaxSet,
      },
    );
  }

  // Restore original isPinned flags on untouched exams & mark deltas
  const repairedDeltas: OutageRepairDelta[] = [];
  let untouchedCount = 0;

  solveResult.schedule = solveResult.schedule.map((nextItem) => {
    const oldItem = oldByCourse.get(nextItem.courseId);
    const course = courseMap.get(nextItem.courseId);

    if (oldItem) {
      const oldRooms = getExamAllocations(oldItem)
        .map((a) => roomMap.get(a.roomId)?.name ?? a.roomId);
      const newRooms = getExamAllocations(nextItem)
        .map((a) => roomMap.get(a.roomId)?.name ?? a.roomId);
      const changed =
        oldItem.timeslotId !== nextItem.timeslotId ||
        oldRooms.join(',') !== newRooms.join(',');

      if (!changed) {
        untouchedCount++;
        return {
          ...nextItem,
          isPinned: oldItem.isPinned,
          assignedBy: oldItem.assignedBy,
          wasRepaired: false,
        };
      }

      const prevSlot = slotMap.get(oldItem.timeslotId);
      const nextSlot = slotMap.get(nextItem.timeslotId);
      repairedDeltas.push({
        courseId: nextItem.courseId,
        courseCode: course?.code ?? nextItem.courseId,
        courseTitle: course?.title ?? '',
        previousTimeslotLabel: prevSlot?.label ?? oldItem.timeslotId,
        previousRooms: oldRooms,
        newTimeslotLabel: nextSlot?.label ?? nextItem.timeslotId,
        newRooms,
        reason: options.outageReason || 'Re-allocated around room/slot outage',
      });

      return {
        ...nextItem,
        isPinned: oldItem.isPinned,
        assignedBy: 'repair',
        wasRepaired: true,
      };
    }

    return nextItem;
  });

  return {
    solveResult,
    report: {
      unavailableRoomIds: Array.from(badRoomSet),
      unavailableBuildings: Array.from(badBuildings),
      unavailableTimeslotIds: options.unavailableTimeslotIds,
      impactedCourseIds: Array.from(impactedIds),
      untouchedCount,
      repairedDeltas,
      solved: solveResult.metrics.solved,
      reason: solveResult.metrics.failureReason,
    },
  };
}

export function runNaiveBacktracking(
  courses: Course[],
  rooms: Room[],
  timeslots: TimeSlot[],
  enrollments: Enrollment[],
  options: { maxNodes?: number; timeLimitMs?: number } = {},
): {
  solveTimeMs: number;
  backtracks: number;
  nodesVisited: number;
  solved: boolean;
  timedOut: boolean;
} {
  const start = performance.now();
  const maxNodes = options.maxNodes ?? 80_000;
  const timeLimitMs = options.timeLimitMs ?? 350;

  const { adjacency } = buildConflictStructures(courses, enrollments);
  const assignedSlot = new Map<string, string>();
  const usedRoomSlot = new Map<string, Set<string>>();
  for (const t of timeslots) {
    usedRoomSlot.set(t.id, new Set<string>());
  }

  let nodesVisited = 0;
  let backtracks = 0;
  let timedOut = false;

  function naiveSearch(idx: number): boolean {
    if (idx === courses.length) return true;
    if (nodesVisited >= maxNodes || performance.now() - start >= timeLimitMs) {
      timedOut = true;
      return false;
    }

    const course = courses[idx];
    const neighbors = adjacency.get(course.id)!;

    for (const slot of timeslots) {
      const occupied = usedRoomSlot.get(slot.id)!;
      const split = selectRoomsForCourse(course, occupied, rooms);
      if (!split) continue;

      nodesVisited++;
      if (nodesVisited >= maxNodes || performance.now() - start >= timeLimitMs) {
        timedOut = true;
        return false;
      }

      let studentConflict = false;
      for (const nbId of neighbors.keys()) {
        if (assignedSlot.get(nbId) === slot.id) {
          studentConflict = true;
          break;
        }
      }
      if (studentConflict) continue;

      assignedSlot.set(course.id, slot.id);
      for (const part of split) occupied.add(part.room.id);

      if (naiveSearch(idx + 1)) return true;

      assignedSlot.delete(course.id);
      for (const part of split) occupied.delete(part.room.id);
      if (timedOut) return false;
      backtracks++;
    }

    return false;
  }

  const solved = naiveSearch(0);
  const solveTimeMs = Math.round((performance.now() - start) * 100) / 100;

  return {
    solveTimeMs,
    backtracks,
    nodesVisited,
    solved,
    timedOut,
  };
}

export function generateBenchmarkReport(
  courses: Course[],
  rooms: Room[],
  timeslots: TimeSlot[],
  enrollments: Enrollment[],
): BenchmarkReport {
  const { edges } = buildConflictStructures(courses, enrollments);
  const mrvCurrent = solveScheduleCSP(courses, rooms, timeslots, enrollments, []);
  const naiveCurrent = runNaiveBacktracking(courses, rooms, timeslots, enrollments, {
    maxNodes: 80_000,
    timeLimitMs: 300,
  });

  const total = courses.length;
  const rawSteps = [8, 16, 24, 32, total].filter((n) => n <= total && n > 0);
  const steps = Array.from(new Set(rawSteps)).sort((a, b) => a - b);

  const scalabilityCurve: BenchmarkPoint[] = steps.map((count) => {
    const subCourses = courses.slice(0, count);
    const subCourseSet = new Set(subCourses.map((c) => c.id));
    const subEnrollments = enrollments.filter((e) => subCourseSet.has(e.courseId));
    const subStruct = buildConflictStructures(subCourses, subEnrollments);

    const mrvRes = solveScheduleCSP(subCourses, rooms, timeslots, subEnrollments, []);
    const naiveRes = runNaiveBacktracking(subCourses, rooms, timeslots, subEnrollments, {
      maxNodes: 60_000,
      timeLimitMs: 220,
    });

    return {
      courseCount: count,
      edgeCount: subStruct.edges.length,
      mrvFcTimeMs: mrvRes.metrics.solveTimeMs,
      mrvFcBacktracks: mrvRes.metrics.backtracks,
      mrvFcNodes: mrvRes.metrics.nodesVisited,
      naiveTimeMs: naiveRes.solveTimeMs,
      naiveBacktracks: naiveRes.backtracks,
      naiveNodes: naiveRes.nodesVisited,
      naiveTimedOut: naiveRes.timedOut,
    };
  });

  return {
    generatedAt: new Date().toISOString(),
    currentInstance: {
      courseCount: courses.length,
      roomCount: rooms.length,
      timeslotCount: timeslots.length,
      enrollmentCount: enrollments.length,
      edgeCount: edges.length,
      mrvFc: {
        solveTimeMs: mrvCurrent.metrics.solveTimeMs,
        backtracks: mrvCurrent.metrics.backtracks,
        nodesVisited: mrvCurrent.metrics.nodesVisited,
        prunedCount: mrvCurrent.metrics.prunedCount,
        solved: mrvCurrent.metrics.solved,
      },
      naive: naiveCurrent,
    },
    scalabilityCurve,
  };
}
