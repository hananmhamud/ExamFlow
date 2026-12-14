export type Language = 'en' | 'am';
export type PortalSection = 'overview' | 'workspace' | 'graph' | 'benchmarks' | 'portal';

export type RoomType = 'LECTURE_HALL' | 'COMPUTER_LAB' | 'DRAWING_STUDIO';
export type RequiredRoomType = 'ANY' | RoomType;

export interface Course {
  id: string;
  code: string;
  title: string;
  department: string;
  campus: string;
  instructor: string;
  enrolledCount: number;
  durationMinutes: number;
  requiredRoomType: RequiredRoomType;
  requiresGroundFloor: boolean;
}

export interface Room {
  id: string;
  name: string;
  building: string;
  campus: string;
  capacity: number;
  roomType: RoomType;
  isGroundFloor: boolean;
  hasComputers?: boolean;
}

export interface TimeSlot {
  id: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  label: string;
  ethiopianLabel?: string;
  dayIndex: number;
}

export interface Student {
  id: string;
  studentNumber: string;
  fullName: string;
  major: string;
  yearLevel: number;
}

export interface Enrollment {
  studentId: string;
  courseId: string;
}

export interface Invigilator {
  id: string;
  staffCode: string;
  fullName: string;
  department: string;
  maxShifts: number;
}

export type PreferenceRole = 'INSTRUCTOR' | 'STUDENT';
export type PreferenceStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CONFLICT_OVERRIDDEN';

export interface ExamPreference {
  id: number;
  requesterName: string;
  requesterRole: PreferenceRole;
  requesterCode: string;
  courseId: string;
  preferredTimeslotId: string;
  preferredRoomId: string | null;
  reason: string;
  status: PreferenceStatus;
  resolutionNote?: string | null;
  createdAt: string;
}

export interface ExamPreferenceView extends ExamPreference {
  courseCode: string;
  courseTitle: string;
  timeslotLabel: string;
  roomName: string | null;
  compatible: boolean;
  compatibilityHints: string[];
}

export interface RoomAllocation {
  roomId: string;
  assignedSeats: number;
  studentRangeStart: number;
  studentRangeEnd: number;
  studentNumberStart?: string;
  studentNumberEnd?: string;
  studentIds?: string[];
  seatMap?: Record<string, string>;
  invigilatorId?: string;
  invigilatorName?: string;
}

export interface ScheduledExam {
  courseId: string;
  timeslotId: string;
  roomId: string; // Primary room ID (allocations[0].roomId)
  allocations?: RoomAllocation[];
  invigilatorId?: string; // Primary invigilator ID (allocations[0].invigilatorId)
  isPinned: boolean;
  assignedBy: 'csp_solver' | 'manual' | 'repair';
  mrvDomainSize?: number;
  degreeScore?: number;
  roomWaste?: number;
  matchedPreferenceId?: number;
  matchedPreferenceBy?: string;
  wasRepaired?: boolean;
}

export interface WellnessConfig {
  avoidBackToBack: boolean;
  maxExamsPerDay: number;
}

export interface ConflictViolation {
  type:
    | 'student_conflict'
    | 'room_double_booking'
    | 'capacity_exceeded'
    | 'invigilator_double_booking'
    | 'invigilator_overload'
    | 'room_feature_mismatch'
    | 'accessibility_mismatch'
    | 'campus_mismatch'
    | 'cross_campus_conflict';
  severity: 'error';
  courseIds: string[];
  timeslotId: string;
  roomId?: string;
  invigilatorId?: string;
  affectedStudents?: number;
  sampleStudentIds?: string[];
  message: string;
}

export interface ConflictGraphNode {
  courseId: string;
  code: string;
  title: string;
  department: string;
  enrolledCount: number;
  degree: number;
  totalSharedStudents: number;
}

export interface ConflictGraphEdge {
  source: string;
  target: string;
  weight: number;
}

export interface ConflictMatrixData {
  courses: Array<{ id: string; code: string; title: string; department: string }>;
  matrix: number[][];
  maxWeight: number;
}

export interface SolverMetrics {
  solveTimeMs: number;
  backtracks: number;
  nodesVisited: number;
  prunedCount: number;
  roomUtilizationPct: number;
  totalSeatCapacityUsed: number;
  totalEnrolledSeats: number;
  conflictCount: number;
  scheduledCount: number;
  totalCourses: number;
  solved: boolean;
  failureReason?: string;
  preferencesHonoredPct: number;
  preferencesHonoredCount: number;
  approvedPreferencesCount: number;
  backToBackStudentCount: number;
  overDailyLimitStudentCount: number;
  studentFatigueScore: number;
  splitCoursesCount: number;
  assignedInvigilatorsCount: number;
}

export interface InvigilatorWorkload {
  invigilator: Invigilator;
  assignedShifts: number;
  courses: Array<{ courseCode: string; roomName: string; slotLabel: string }>;
}

export interface OutageRepairDelta {
  courseId: string;
  courseCode: string;
  courseTitle: string;
  previousTimeslotLabel: string;
  previousRooms: string[];
  newTimeslotLabel: string;
  newRooms: string[];
  reason: string;
}

export interface OutageRepairReport {
  unavailableRoomIds: string[];
  unavailableBuildings?: string[];
  unavailableTimeslotIds: string[];
  impactedCourseIds: string[];
  untouchedCount: number;
  repairedDeltas: OutageRepairDelta[];
  solved: boolean;
  reason?: string;
}

export interface BenchmarkPoint {
  courseCount: number;
  edgeCount: number;
  mrvFcTimeMs: number;
  mrvFcBacktracks: number;
  mrvFcNodes: number;
  naiveTimeMs: number;
  naiveBacktracks: number;
  naiveNodes: number;
  naiveTimedOut: boolean;
}

export interface BenchmarkReport {
  generatedAt: string;
  currentInstance: {
    courseCount: number;
    roomCount: number;
    timeslotCount: number;
    enrollmentCount: number;
    edgeCount: number;
    mrvFc: {
      solveTimeMs: number;
      backtracks: number;
      nodesVisited: number;
      prunedCount: number;
      solved: boolean;
    };
    naive: {
      solveTimeMs: number;
      backtracks: number;
      nodesVisited: number;
      solved: boolean;
      timedOut: boolean;
    };
  };
  scalabilityCurve: BenchmarkPoint[];
}

export interface ExamFlowDataset {
  courses: Course[];
  rooms: Room[];
  timeslots: TimeSlot[];
  students: Student[];
  enrollments: Enrollment[];
  invigilators: Invigilator[];
  schedule: ScheduledExam[];
  preferences: ExamPreference[];
  wellnessConfig: WellnessConfig;
  lastSolverMetrics: SolverMetrics | null;
}
