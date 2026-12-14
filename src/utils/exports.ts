import type { Course, Invigilator, Language, Room, ScheduledExam, TimeSlot } from '../types/examflow';
import { formatEthiopianTime } from './i18n';

export interface ResolvedScheduleRow {
  courseId: string;
  courseCode: string;
  courseTitle: string;
  department: string;
  campus: string;
  instructor: string;
  enrolledCount: number;
  date: string;
  startTime: string;
  endTime: string;
  ethiopianTimeLabel: string;
  roomName: string;
  building: string;
  roomCapacity: number;
  isGroundFloor: boolean;
  roomType: string;
  isSplit: boolean;
  splitSummary?: string;
  seatRangeLabel?: string;
  seatCode?: string;
  invigilatorName?: string;
  isPinned: boolean;
  wasRepaired?: boolean;
}

export function resolveScheduleRows(
  schedule: ScheduledExam[],
  courses: Course[],
  rooms: Room[],
  timeslots: TimeSlot[],
  options?: {
    studentId?: string;
    invigilators?: Invigilator[];
    lang?: Language;
  },
): ResolvedScheduleRow[] {
  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const slotMap = new Map(timeslots.map((t) => [t.id, t]));
  const invMap = new Map((options?.invigilators ?? []).map((i) => [i.id, i]));

  const rows: ResolvedScheduleRow[] = [];
  for (const item of schedule) {
    const c = courseMap.get(item.courseId);
    const t = slotMap.get(item.timeslotId);
    if (!c || !t) continue;

    const allocs =
      item.allocations && item.allocations.length > 0
        ? item.allocations
        : [
            {
              roomId: item.roomId,
              assignedSeats: c.enrolledCount,
              studentRangeStart: 1,
              studentRangeEnd: c.enrolledCount,
              invigilatorId: item.invigilatorId,
            },
          ];

    const isSplit = allocs.length > 1;
    let targetAlloc = allocs[0];
    if (options?.studentId && isSplit) {
      const found = allocs.find((a) => a.studentIds?.includes(options.studentId!));
      if (found) targetAlloc = found;
    }

    const primaryRoom = roomMap.get(targetAlloc.roomId);
    if (!primaryRoom) continue;

    const invNames = allocs
      .map((a) => {
        if (a.invigilatorName) return a.invigilatorName;
        if (a.invigilatorId) return invMap.get(a.invigilatorId)?.fullName;
        return undefined;
      })
      .filter((x): x is string => Boolean(x));

    const targetInvName =
      targetAlloc.invigilatorName ??
      (targetAlloc.invigilatorId ? invMap.get(targetAlloc.invigilatorId)?.fullName : undefined) ??
      invNames[0];

    const splitSummary = isSplit
      ? allocs
          .map((a) => {
            const rm = roomMap.get(a.roomId);
            const range =
              a.studentNumberStart && a.studentNumberEnd
                ? `${a.studentNumberStart}–${a.studentNumberEnd}`
                : `#${a.studentRangeStart}–${a.studentRangeEnd}`;
            return `${rm?.name ?? a.roomId} (${range})`;
          })
          .join(' | ')
      : undefined;

    const seatRangeLabel =
      targetAlloc.studentNumberStart && targetAlloc.studentNumberEnd
        ? `${targetAlloc.studentNumberStart}–${targetAlloc.studentNumberEnd}`
        : `Seats ${targetAlloc.studentRangeStart}–${targetAlloc.studentRangeEnd}`;

    const displayRoomName =
      options?.studentId || !isSplit
        ? primaryRoom.name
        : allocs.map((a) => roomMap.get(a.roomId)?.name ?? a.roomId).join(' + ');

    const combinedCap =
      options?.studentId || !isSplit
        ? primaryRoom.capacity
        : allocs.reduce((sum, a) => sum + (roomMap.get(a.roomId)?.capacity ?? 0), 0);

    const seatCode = options?.studentId ? targetAlloc.seatMap?.[options.studentId] : undefined;
    const ethiopianTimeLabel = formatEthiopianTime(
      t.startTime,
      t.endTime,
      options?.lang ?? 'en',
    );

    rows.push({
      courseId: c.id,
      courseCode: c.code,
      courseTitle: c.title,
      department: c.department,
      campus: primaryRoom.campus || c.campus || 'Main Campus',
      instructor: c.instructor,
      enrolledCount: options?.studentId && isSplit ? targetAlloc.assignedSeats : c.enrolledCount,
      date: t.date,
      startTime: t.startTime,
      endTime: t.endTime,
      ethiopianTimeLabel,
      roomName: displayRoomName,
      building: primaryRoom.building,
      roomCapacity: combinedCap,
      isGroundFloor: primaryRoom.isGroundFloor,
      roomType: primaryRoom.roomType,
      isSplit,
      splitSummary,
      seatRangeLabel,
      seatCode,
      invigilatorName: options?.studentId || !isSplit ? targetInvName : invNames.join(' / '),
      isPinned: item.isPinned,
      wasRepaired: item.wasRepaired,
    });
  }

  return rows.sort((a, b) =>
    `${a.date} ${a.startTime} ${a.courseCode}`.localeCompare(
      `${b.date} ${b.startTime} ${b.courseCode}`,
    ),
  );
}

function escapeCsvCell(value: string | number | boolean): string {
  let str = String(value);
  if (/^\s*[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadScheduleCsv(filename: string, rows: ResolvedScheduleRow[]): void {
  const headers = [
    'Course Code',
    'Course Title',
    'Department',
    'Campus',
    'Instructor',
    'Invigilator',
    'Enrolled',
    'Exam Date',
    'Start Time',
    'End Time',
    'Ethiopian Local Time',
    'Room',
    'Building',
    'Room Capacity',
    'Ground Floor',
    'Seat Number / Range',
    'Locked',
  ];
  const lines = [
    headers.join(','),
    ...rows.map((r) =>
      [
        r.courseCode,
        r.courseTitle,
        r.department,
        r.campus,
        r.instructor,
        r.invigilatorName || 'Unassigned',
        r.enrolledCount,
        r.date,
        r.startTime,
        r.endTime,
        r.ethiopianTimeLabel,
        r.roomName,
        r.building,
        r.roomCapacity,
        r.isGroundFloor ? 'Yes' : 'No',
        r.seatCode || r.seatRangeLabel || '',
        r.isPinned ? 'Yes' : 'No',
      ]
        .map(escapeCsvCell)
        .join(','),
    ),
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(filename, blob);
}

function formatIcsDateTime(date: string, time: string): string {
  const cleanDate = date.replace(/\D/g, '').slice(0, 8).padEnd(8, '0');
  const cleanTime = time.replace(/\D/g, '').slice(0, 4).padEnd(4, '0') + '00';
  return `${cleanDate}T${cleanTime}`;
}

function escapeIcsText(value: string): string {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

export function downloadScheduleIcs(
  filename: string,
  calendarTitle: string,
  rows: ResolvedScheduleRow[],
): void {
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const events = rows.map((r, idx) => {
    const dtStart = formatIcsDateTime(r.date, r.startTime);
    const dtEnd = formatIcsDateTime(r.date, r.endTime);
    const uid = `examflow-${r.courseCode.toLowerCase().replace(/[^a-z0-9-]/g, '')}-${dtStart}-${idx}@examflow.edu`;
    const desc = [
      `Time: ${r.ethiopianTimeLabel}`,
      `Instructor: ${r.instructor}`,
      `Invigilator: ${r.invigilatorName || 'TBD'}`,
      `Department: ${r.department}`,
      `Seat: ${r.seatCode || r.seatRangeLabel || r.enrolledCount}`,
    ]
      .map(escapeIcsText)
      .join('\\n');

    return [
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART:${dtStart}`,
      `DTEND:${dtEnd}`,
      `SUMMARY:${escapeIcsText(`${r.courseCode} Final Exam — ${r.courseTitle}`)}`,
      `LOCATION:${escapeIcsText(`${r.roomName}, ${r.building} (${r.campus})`)}`,
      `DESCRIPTION:${desc}`,
      'END:VEVENT',
    ].join('\r\n');
  });

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ExamFlow//University Exam Scheduler//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeIcsText(calendarTitle)}`,
    ...events,
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8;' });
  triggerDownload(filename, blob);
}

function triggerDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseCsvText(csvText: string): Record<string, string>[] {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const splitLine = (line: string): string[] => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const headers = splitLine(lines[0]).map((h) => h.toLowerCase().replace(/\s+/g, '_'));
  const records: Record<string, string>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = splitLine(lines[i]);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (!h || h === '__proto__' || h === 'constructor' || h === 'prototype') return;
      row[h] = values[idx] ?? '';
    });
    records.push(row);
  }
  return records;
}
