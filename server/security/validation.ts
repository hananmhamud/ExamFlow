import type {
  Course,
  Invigilator,
  PreferenceRole,
  PreferenceStatus,
  RequiredRoomType,
  Room,
  RoomType,
  ScheduledExam,
  TimeSlot,
  WellnessConfig,
} from '../../src/types/examflow.ts';

export function cleanText(value: unknown, maxLength = 160): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLength);
}

export function cleanId(value: unknown, maxLength = 48): string {
  const raw = cleanText(value, maxLength);
  return raw.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function validateCourseInput(body: unknown): { ok: true; course: Course } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Invalid course payload.' };
  const b = body as Record<string, unknown>;
  const code = cleanText(b.code, 24).toUpperCase();
  const title = cleanText(b.title, 180);
  if (!code || !title) {
    return { ok: false, error: 'Course code and title are required.' };
  }
  const enrolledCount = Number(b.enrolledCount ?? 30);
  const durationMinutes = Number(b.durationMinutes ?? 150);
  if (!Number.isFinite(enrolledCount) || enrolledCount < 1 || enrolledCount > 5000) {
    return { ok: false, error: 'Enrolled count must be between 1 and 5000.' };
  }
  if (!Number.isFinite(durationMinutes) || durationMinutes < 30 || durationMinutes > 480) {
    return { ok: false, error: 'Exam duration must be between 30 and 480 minutes.' };
  }
  const reqTypeRaw = cleanText(b.requiredRoomType, 32).toUpperCase();
  const requiredRoomType: RequiredRoomType =
    reqTypeRaw === 'COMPUTER_LAB' || reqTypeRaw === 'DRAWING_STUDIO' || reqTypeRaw === 'LECTURE_HALL'
      ? reqTypeRaw
      : 'ANY';

  return {
    ok: true,
    course: {
      id: cleanId(b.id, 32) || `CRS-${Date.now().toString(36).toUpperCase()}`,
      code,
      title,
      department: cleanText(b.department, 100) || 'General',
      campus: cleanText(b.campus, 100) || 'Main Campus',
      instructor: cleanText(b.instructor, 120) || 'Faculty Staff',
      enrolledCount: Math.round(enrolledCount),
      durationMinutes: Math.round(durationMinutes),
      requiredRoomType,
      requiresGroundFloor: Boolean(b.requiresGroundFloor),
    },
  };
}

export function validateRoomInput(body: unknown): { ok: true; room: Room } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Invalid room payload.' };
  const b = body as Record<string, unknown>;
  const name = cleanText(b.name, 100);
  const capacity = Number(b.capacity);
  if (!name || !Number.isFinite(capacity) || capacity < 1 || capacity > 2500) {
    return { ok: false, error: 'Room name and capacity (1–2500) are required.' };
  }
  const rawType = cleanText(b.roomType, 32).toUpperCase();
  const roomType: RoomType =
    rawType === 'COMPUTER_LAB' || rawType === 'DRAWING_STUDIO'
      ? rawType
      : b.hasComputers
        ? 'COMPUTER_LAB'
        : 'LECTURE_HALL';

  return {
    ok: true,
    room: {
      id: cleanId(b.id, 32) || `RM-${Date.now().toString(36).toUpperCase()}`,
      name,
      building: cleanText(b.building, 100) || 'Central Hall',
      campus: cleanText(b.campus, 100) || 'Main Campus',
      capacity: Math.round(capacity),
      roomType,
      isGroundFloor: Boolean(b.isGroundFloor),
      hasComputers: roomType === 'COMPUTER_LAB',
    },
  };
}

export function validateInvigilatorInput(
  body: unknown,
): { ok: true; invigilator: Invigilator } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Invalid invigilator payload.' };
  const b = body as Record<string, unknown>;
  const staffCode = cleanText(b.staffCode, 32).toUpperCase();
  const fullName = cleanText(b.fullName, 140);
  const maxShifts = Number(b.maxShifts ?? 4);
  if (!staffCode || !fullName) {
    return { ok: false, error: 'Staff code and full name are required.' };
  }
  if (!Number.isFinite(maxShifts) || maxShifts < 1 || maxShifts > 20) {
    return { ok: false, error: 'Max shifts must be between 1 and 20.' };
  }
  return {
    ok: true,
    invigilator: {
      id: cleanId(b.id, 32) || `INV-${Date.now().toString(36).toUpperCase()}`,
      staffCode,
      fullName,
      department: cleanText(b.department, 100) || 'General',
      maxShifts: Math.round(maxShifts),
    },
  };
}

export function validateTimeslotInput(
  body: unknown,
): { ok: true; slot: TimeSlot } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Invalid time slot payload.' };
  const b = body as Record<string, unknown>;
  const date = cleanText(b.date, 20);
  const startTime = cleanText(b.startTime, 10);
  const endTime = cleanText(b.endTime, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { ok: false, error: 'Date must follow YYYY-MM-DD format.' };
  }
  if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) {
    return { ok: false, error: 'Start and end time must follow HH:MM format.' };
  }

  const toEthiopian = (hhmm: string) => {
    const [hStr, mStr] = hhmm.split(':');
    const h24 = Number(hStr);
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    const suffix = h24 >= 12 ? 'PM' : 'AM';
    let ethH = (h24 - 6 + 12) % 12;
    if (ethH === 0) ethH = 12;
    return { std: `${h12}:${mStr || '00'} ${suffix}`, eth: `${ethH}:${mStr || '00'}` };
  };
  const st = toEthiopian(startTime);
  const en = toEthiopian(endTime);
  const startHour = Number(startTime.split(':')[0] || 8);
  const sessionName =
    startHour < 12 ? 'Morning Session' : startHour < 17 ? 'Afternoon Session' : 'Evening Session';
  const defaultEthLabel = `${date} · ${sessionName}: ${st.eth} – ${en.eth} LT (${st.std.replace(/ (AM|PM)$/, '')} – ${en.std})`;

  const dayIndex = Number(b.dayIndex ?? 0);
  return {
    ok: true,
    slot: {
      id: cleanId(b.id, 32) || `TS-${Date.now().toString(36).toUpperCase()}`,
      date,
      startTime,
      endTime,
      label: cleanText(b.label, 120) || `${date} · ${startTime}–${endTime}`,
      ethiopianLabel: cleanText(b.ethiopianLabel, 160) || defaultEthLabel,
      dayIndex: Number.isFinite(dayIndex) ? Math.max(0, Math.min(60, Math.round(dayIndex))) : 0,
    },
  };
}

export function validatePreferenceInput(body: unknown):
  | {
      ok: true;
      data: {
        requesterName: string;
        requesterRole: PreferenceRole;
        requesterCode: string;
        courseId: string;
        preferredTimeslotId: string;
        preferredRoomId: string | null;
        reason: string;
      };
    }
  | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Invalid preference request payload.' };
  }
  const b = body as Record<string, unknown>;
  const requesterName = cleanText(b.requesterName, 120);
  const requesterCode = cleanText(b.requesterCode, 40).toUpperCase();
  const courseId = cleanId(b.courseId, 32);
  const preferredTimeslotId = cleanId(b.preferredTimeslotId, 32);
  const preferredRoomId = b.preferredRoomId ? cleanId(b.preferredRoomId, 32) : null;
  const reason = cleanText(b.reason, 500);

  if (!requesterName || !requesterCode || !courseId || !preferredTimeslotId || reason.length < 4) {
    return {
      ok: false,
      error: 'Requester name, ID code, course, time slot, and a clear reason (4+ chars) are required.',
    };
  }
  const role: PreferenceRole =
    cleanText(b.requesterRole, 20).toUpperCase() === 'INSTRUCTOR' ? 'INSTRUCTOR' : 'STUDENT';

  return {
    ok: true,
    data: {
      requesterName,
      requesterRole: role,
      requesterCode,
      courseId,
      preferredTimeslotId,
      preferredRoomId,
      reason,
    },
  };
}

export function validateWellnessInput(
  body: unknown,
  current: WellnessConfig,
): { ok: true; config: WellnessConfig } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Invalid wellness config.' };
  const b = body as Record<string, unknown>;
  const maxExams =
    b.maxExamsPerDay !== undefined ? Number(b.maxExamsPerDay) : current.maxExamsPerDay;
  if (!Number.isFinite(maxExams) || maxExams < 1 || maxExams > 3) {
    return { ok: false, error: 'maxExamsPerDay must be between 1 and 3.' };
  }
  return {
    ok: true,
    config: {
      avoidBackToBack:
        b.avoidBackToBack !== undefined ? Boolean(b.avoidBackToBack) : current.avoidBackToBack,
      maxExamsPerDay: Math.round(maxExams),
    },
  };
}

export function validateScheduleArray(
  raw: unknown,
): { ok: true; schedule: ScheduledExam[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || raw.length > 500) {
    return { ok: false, error: 'Schedule must be an array of at most 500 items.' };
  }
  const seenCourseIds = new Set<string>();
  const sanitized: ScheduledExam[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') {
      return { ok: false, error: 'Malformed schedule entry.' };
    }
    const s = item as Record<string, unknown>;
    const courseId = cleanId(s.courseId, 32);
    const timeslotId = cleanId(s.timeslotId, 32);
    const roomId = cleanId(s.roomId, 32);
    if (!courseId || !timeslotId || !roomId) {
      return { ok: false, error: 'Each scheduled exam must specify courseId, timeslotId, and roomId.' };
    }
    if (seenCourseIds.has(courseId)) {
      return { ok: false, error: `Duplicate schedule entry for course ${courseId}.` };
    }
    seenCourseIds.add(courseId);

    const assignedBy =
      s.assignedBy === 'manual' ? 'manual' : s.assignedBy === 'repair' ? 'repair' : 'csp_solver';

    const clampFiniteInt = (val: unknown, min: number, max: number, fallback: number) => {
      const n = Number(val);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
    };

    const allocations = Array.isArray(s.allocations)
      ? s.allocations
          .slice(0, 12)
          .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
          .map((a) => ({
            roomId: cleanId(a.roomId, 32) || roomId,
            assignedSeats: clampFiniteInt(a.assignedSeats, 0, 5000, 0),
            studentRangeStart: clampFiniteInt(a.studentRangeStart, 1, 5000, 1),
            studentRangeEnd: clampFiniteInt(a.studentRangeEnd, 1, 5000, 1),
            studentNumberStart: a.studentNumberStart ? cleanText(a.studentNumberStart, 32) : undefined,
            studentNumberEnd: a.studentNumberEnd ? cleanText(a.studentNumberEnd, 32) : undefined,
            studentIds: Array.isArray(a.studentIds)
              ? a.studentIds.slice(0, 5000).map((id) => cleanId(id, 32)).filter(Boolean)
              : undefined,
            invigilatorId: a.invigilatorId ? cleanId(a.invigilatorId, 32) : undefined,
            invigilatorName: a.invigilatorName ? cleanText(a.invigilatorName, 120) : undefined,
          }))
      : undefined;

    sanitized.push({
      courseId,
      timeslotId,
      roomId,
      allocations,
      invigilatorId: s.invigilatorId ? cleanId(s.invigilatorId, 32) : undefined,
      isPinned: Boolean(s.isPinned),
      assignedBy,
      wasRepaired: Boolean(s.wasRepaired),
    });
  }
  return { ok: true, schedule: sanitized };
}

export function validatePreferenceStatus(value: unknown): PreferenceStatus | null {
  const allowed: PreferenceStatus[] = ['PENDING', 'APPROVED', 'REJECTED', 'CONFLICT_OVERRIDDEN'];
  const normalized = cleanText(value, 32).toUpperCase() as PreferenceStatus;
  return allowed.includes(normalized) ? normalized : null;
}
