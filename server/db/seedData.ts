import type {
  Course,
  Enrollment,
  ExamPreference,
  Invigilator,
  Room,
  Student,
  TimeSlot,
  WellnessConfig,
} from '../../src/types/examflow.ts';

function mulberry32(seed: number) {
  let a = seed;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRealisticSeedData(): {
  courses: Course[];
  rooms: Room[];
  timeslots: TimeSlot[];
  students: Student[];
  enrollments: Enrollment[];
  invigilators: Invigilator[];
  preferences: ExamPreference[];
  wellnessConfig: WellnessConfig;
} {
  const rng = mulberry32(20261212);

  // Max single room capacity is 200 so 320-student & 260-student common courses trigger multi-room splits
  const rooms: Room[] = [
    // Main Campus (Total Ground Floor = 200 + 160 + 55 = 415; Total = 615)
    { id: 'RM-101', name: 'Main Auditorium A', building: 'Central Hall', campus: 'Main Campus', capacity: 200, roomType: 'LECTURE_HALL', isGroundFloor: true, hasComputers: false },
    { id: 'RM-102', name: 'Nelson Mandela Hall B', building: 'Founders Wing', campus: 'Main Campus', capacity: 160, roomType: 'LECTURE_HALL', isGroundFloor: true, hasComputers: false },
    { id: 'RM-106', name: 'Founders Hall 304', building: 'Central Hall', campus: 'Main Campus', capacity: 110, roomType: 'LECTURE_HALL', isGroundFloor: false, hasComputers: false },
    { id: 'RM-111', name: 'Economics Seminar Hall', building: 'West Quad', campus: 'Main Campus', capacity: 90, roomType: 'LECTURE_HALL', isGroundFloor: false, hasComputers: false },
    { id: 'RM-110', name: 'Humanities Room 208', building: 'West Quad', campus: 'Main Campus', capacity: 55, roomType: 'LECTURE_HALL', isGroundFloor: true, hasComputers: false },

    // Technology Campus (Engineering + Computer Labs + Drawing Studio)
    { id: 'RM-103', name: 'Engineering Lecture Hall', building: 'Turing Wing', campus: 'Technology Campus', capacity: 175, roomType: 'LECTURE_HALL', isGroundFloor: true, hasComputers: false },
    { id: 'RM-105', name: 'CS Lab Pavilion 1', building: 'Turing Wing', campus: 'Technology Campus', capacity: 95, roomType: 'COMPUTER_LAB', isGroundFloor: true, hasComputers: true },
    { id: 'RM-107', name: 'Drawing & CAD Studio 101', building: 'Architecture Wing', campus: 'Technology Campus', capacity: 75, roomType: 'DRAWING_STUDIO', isGroundFloor: true, hasComputers: false },
    { id: 'RM-109', name: 'CS Lab Pavilion 2', building: 'Turing Wing', campus: 'Technology Campus', capacity: 60, roomType: 'COMPUTER_LAB', isGroundFloor: false, hasComputers: true },

    // Science Campus (Math, Physics, Biology, Chemistry)
    { id: 'RM-104', name: 'Science Amphitheater', building: 'Curie Hall', campus: 'Science Campus', capacity: 180, roomType: 'LECTURE_HALL', isGroundFloor: true, hasComputers: false },
    { id: 'RM-112', name: 'Curie Hall 204', building: 'Curie Hall', campus: 'Science Campus', capacity: 135, roomType: 'LECTURE_HALL', isGroundFloor: false, hasComputers: false },
    { id: 'RM-108', name: 'Biomedical Studio 110', building: 'Curie Hall', campus: 'Science Campus', capacity: 95, roomType: 'LECTURE_HALL', isGroundFloor: true, hasComputers: false },
  ];

  const examDates = [
    '2026-12-14',
    '2026-12-15',
    '2026-12-16',
    '2026-12-17',
    '2026-12-18',
    '2026-12-19',
  ];
  const dayNames = ['Mon Dec 14', 'Tue Dec 15', 'Wed Dec 16', 'Thu Dec 17', 'Fri Dec 18', 'Sat Dec 19'];
  const windows = [
    {
      start: '08:30',
      end: '11:30',
      ethiopian: 'Morning Session: 2:30 – 5:30 LT (8:30 – 11:30 AM)',
    },
    {
      start: '14:00',
      end: '17:00',
      ethiopian: 'Afternoon Session: 8:00 – 11:00 LT (2:00 – 5:00 PM)',
    },
    {
      start: '17:30',
      end: '19:30',
      ethiopian: 'Evening Session: 11:30 – 1:30 LT (5:30 – 7:30 PM)',
    },
  ];

  const timeslots: TimeSlot[] = [];
  let slotCounter = 1;
  examDates.forEach((date, dayIndex) => {
    windows.forEach((win) => {
      timeslots.push({
        id: `TS-${String(slotCounter).padStart(2, '0')}`,
        date,
        startTime: win.start,
        endTime: win.end,
        label: `${dayNames[dayIndex]} · ${win.start}–${win.end}`,
        ethiopianLabel: `${dayNames[dayIndex]} · ${win.ethiopian}`,
        dayIndex,
      });
      slotCounter++;
    });
  });

  const courseTemplates: Array<Omit<Course, 'enrolledCount'>> = [
    { id: 'CRS-01', code: 'CS-101', title: 'Introduction to Computer Science', department: 'Computer Science', campus: 'Main Campus', instructor: 'Dr. Elena Rostova', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: true },
    { id: 'CRS-02', code: 'CS-201', title: 'Data Structures & Algorithms', department: 'Computer Science', campus: 'Technology Campus', instructor: 'Prof. Marcus Vance', durationMinutes: 150, requiredRoomType: 'COMPUTER_LAB', requiresGroundFloor: false },
    { id: 'CRS-03', code: 'CS-240', title: 'Computer Organization & Systems', department: 'Computer Science', campus: 'Technology Campus', instructor: 'Dr. Tariq Al-Mansoor', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-04', code: 'CS-310', title: 'Database Management Systems', department: 'Computer Science', campus: 'Technology Campus', instructor: 'Dr. Mei-Ling Chen', durationMinutes: 150, requiredRoomType: 'COMPUTER_LAB', requiresGroundFloor: false },
    { id: 'CRS-05', code: 'CS-325', title: 'Operating Systems Design', department: 'Computer Science', campus: 'Technology Campus', instructor: 'Prof. Henrik Lindqvist', durationMinutes: 150, requiredRoomType: 'COMPUTER_LAB', requiresGroundFloor: true },
    { id: 'CRS-06', code: 'CS-350', title: 'Machine Learning Foundations', department: 'Computer Science', campus: 'Technology Campus', instructor: 'Dr. Priya Ramanathan', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-07', code: 'CS-410', title: 'Distributed Systems Architecture', department: 'Computer Science', campus: 'Technology Campus', instructor: 'Prof. Marcus Vance', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-08', code: 'CS-445', title: 'Constraint Satisfaction & AI Planning', department: 'Computer Science', campus: 'Technology Campus', instructor: 'Dr. Elena Rostova', durationMinutes: 150, requiredRoomType: 'COMPUTER_LAB', requiresGroundFloor: false },

    { id: 'CRS-09', code: 'MATH-101', title: 'Calculus I: Differential', department: 'Mathematics', campus: 'Science Campus', instructor: 'Dr. Arthur Pendelton', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-10', code: 'MATH-102', title: 'Calculus II: Integral & Series', department: 'Mathematics', campus: 'Science Campus', instructor: 'Dr. Sofia Alvarez', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-11', code: 'MATH-204', title: 'Linear Algebra & Matrix Theory', department: 'Mathematics', campus: 'Science Campus', instructor: 'Prof. David K. Osei', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-12', code: 'MATH-215', title: 'Discrete Mathematics', department: 'Mathematics', campus: 'Science Campus', instructor: 'Dr. Nadia Kowalski', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-13', code: 'MATH-310', title: 'Probability & Stochastic Processes', department: 'Mathematics', campus: 'Science Campus', instructor: 'Prof. David K. Osei', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-14', code: 'MATH-340', title: 'Numerical Optimization', department: 'Mathematics', campus: 'Science Campus', instructor: 'Dr. Sofia Alvarez', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },

    { id: 'CRS-15', code: 'PHYS-110', title: 'Classical Mechanics', department: 'Physics', campus: 'Science Campus', instructor: 'Prof. Vikram Patel', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-16', code: 'PHYS-120', title: 'Electromagnetism & Optics', department: 'Physics', campus: 'Science Campus', instructor: 'Dr. Claire Moreau', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-17', code: 'PHYS-240', title: 'Quantum Mechanics I', department: 'Physics', campus: 'Science Campus', instructor: 'Prof. Vikram Patel', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-18', code: 'PHYS-315', title: 'Statistical Thermodynamics', department: 'Physics', campus: 'Science Campus', instructor: 'Dr. Lucas Bergstrom', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-19', code: 'PHYS-405', title: 'Solid State Physics', department: 'Physics', campus: 'Science Campus', instructor: 'Dr. Claire Moreau', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },

    { id: 'CRS-20', code: 'EE-105', title: 'Circuit Analysis I', department: 'Electrical Engineering', campus: 'Technology Campus', instructor: 'Dr. Kenji Takahashi', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-21', code: 'EE-210', title: 'CAD & Digital Logic Blueprints', department: 'Electrical Engineering', campus: 'Technology Campus', instructor: 'Prof. Hannah Abbott', durationMinutes: 150, requiredRoomType: 'DRAWING_STUDIO', requiresGroundFloor: true },
    { id: 'CRS-22', code: 'EE-260', title: 'Signals & Linear Systems', department: 'Electrical Engineering', campus: 'Technology Campus', instructor: 'Dr. Kenji Takahashi', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-23', code: 'EE-330', title: 'VLSI Microelectronics', department: 'Electrical Engineering', campus: 'Technology Campus', instructor: 'Prof. Omar Farooq', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-24', code: 'EE-412', title: 'Wireless Communications', department: 'Electrical Engineering', campus: 'Technology Campus', instructor: 'Prof. Hannah Abbott', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },

    { id: 'CRS-25', code: 'ECON-101', title: 'Principles of Microeconomics', department: 'Economics', campus: 'Main Campus', instructor: 'Prof. Beatrice Holloway', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: true },
    { id: 'CRS-26', code: 'ECON-102', title: 'Principles of Macroeconomics', department: 'Economics', campus: 'Main Campus', instructor: 'Dr. Mateo Silva', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-27', code: 'ECON-220', title: 'Econometrics & Causal Inference', department: 'Economics', campus: 'Main Campus', instructor: 'Prof. Beatrice Holloway', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-28', code: 'ECON-305', title: 'Game Theory & Market Design', department: 'Economics', campus: 'Main Campus', instructor: 'Dr. Samuel Goldstein', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-29', code: 'ECON-360', title: 'Corporate Finance & Valuation', department: 'Economics', campus: 'Main Campus', instructor: 'Dr. Mateo Silva', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-30', code: 'ECON-410', title: 'International Monetary Policy', department: 'Economics', campus: 'Main Campus', instructor: 'Dr. Samuel Goldstein', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },

    { id: 'CRS-31', code: 'BIO-101', title: 'Cellular & Molecular Biology', department: 'Biology', campus: 'Science Campus', instructor: 'Dr. Amara Nwosu', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: true },
    { id: 'CRS-32', code: 'BIO-210', title: 'Genetics & Genomics', department: 'Biology', campus: 'Science Campus', instructor: 'Prof. Daniel Park', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-33', code: 'BIO-250', title: 'Biochemistry & Metabolism', department: 'Biology', campus: 'Science Campus', instructor: 'Dr. Amara Nwosu', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-34', code: 'BIO-320', title: 'Neurobiology & Synaptic Plasticity', department: 'Biology', campus: 'Science Campus', instructor: 'Dr. Camille Laurent', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-35', code: 'BIO-405', title: 'Computational Bioinformatics', department: 'Biology', campus: 'Science Campus', instructor: 'Prof. Daniel Park', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },

    { id: 'CRS-36', code: 'CHEM-105', title: 'General Chemistry', department: 'Chemistry', campus: 'Science Campus', instructor: 'Prof. Martin Richter', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-37', code: 'CHEM-215', title: 'Organic Chemistry I', department: 'Chemistry', campus: 'Science Campus', instructor: 'Dr. Farah Al-Sayed', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-38', code: 'CHEM-305', title: 'Physical Chemistry', department: 'Chemistry', campus: 'Science Campus', instructor: 'Prof. Martin Richter', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },

    { id: 'CRS-39', code: 'HUM-110', title: 'Ethics in Technology & Society', department: 'Humanities', campus: 'Main Campus', instructor: 'Prof. Eleanor Bennett', durationMinutes: 120, requiredRoomType: 'ANY', requiresGroundFloor: true },
    { id: 'CRS-40', code: 'HUM-205', title: 'Modern World History', department: 'Humanities', campus: 'Main Campus', instructor: 'Dr. Jonas Lindholm', durationMinutes: 120, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-41', code: 'LIT-220', title: 'Comparative World Literature', department: 'Humanities', campus: 'Main Campus', instructor: 'Prof. Eleanor Bennett', durationMinutes: 120, requiredRoomType: 'ANY', requiresGroundFloor: false },
    { id: 'CRS-42', code: 'STAT-210', title: 'Applied Statistical Modeling', department: 'Mathematics', campus: 'Science Campus', instructor: 'Dr. Nadia Kowalski', durationMinutes: 150, requiredRoomType: 'ANY', requiresGroundFloor: false },
  ];

  const invigilators: Invigilator[] = [
    { id: 'INV-01', staffCode: 'PROC-101', fullName: 'Dr. Elena Rostova', department: 'Computer Science', maxShifts: 4 },
    { id: 'INV-02', staffCode: 'PROC-102', fullName: 'Prof. Marcus Vance', department: 'Computer Science', maxShifts: 4 },
    { id: 'INV-03', staffCode: 'PROC-103', fullName: 'Dr. Tariq Al-Mansoor', department: 'Computer Science', maxShifts: 4 },
    { id: 'INV-04', staffCode: 'PROC-104', fullName: 'Dr. Mei-Ling Chen', department: 'Computer Science', maxShifts: 4 },
    { id: 'INV-05', staffCode: 'PROC-105', fullName: 'Dr. Arthur Pendelton', department: 'Mathematics', maxShifts: 4 },
    { id: 'INV-06', staffCode: 'PROC-106', fullName: 'Dr. Sofia Alvarez', department: 'Mathematics', maxShifts: 4 },
    { id: 'INV-07', staffCode: 'PROC-107', fullName: 'Prof. David K. Osei', department: 'Mathematics', maxShifts: 4 },
    { id: 'INV-08', staffCode: 'PROC-108', fullName: 'Dr. Nadia Kowalski', department: 'Mathematics', maxShifts: 4 },
    { id: 'INV-09', staffCode: 'PROC-109', fullName: 'Prof. Vikram Patel', department: 'Physics', maxShifts: 4 },
    { id: 'INV-10', staffCode: 'PROC-110', fullName: 'Dr. Claire Moreau', department: 'Physics', maxShifts: 4 },
    { id: 'INV-11', staffCode: 'PROC-111', fullName: 'Dr. Lucas Bergstrom', department: 'Physics', maxShifts: 4 },
    { id: 'INV-12', staffCode: 'PROC-112', fullName: 'Dr. Kenji Takahashi', department: 'Electrical Engineering', maxShifts: 4 },
    { id: 'INV-13', staffCode: 'PROC-113', fullName: 'Prof. Hannah Abbott', department: 'Electrical Engineering', maxShifts: 4 },
    { id: 'INV-14', staffCode: 'PROC-114', fullName: 'Prof. Omar Farooq', department: 'Electrical Engineering', maxShifts: 4 },
    { id: 'INV-15', staffCode: 'PROC-115', fullName: 'Prof. Beatrice Holloway', department: 'Economics', maxShifts: 4 },
    { id: 'INV-16', staffCode: 'PROC-116', fullName: 'Dr. Mateo Silva', department: 'Economics', maxShifts: 4 },
    { id: 'INV-17', staffCode: 'PROC-117', fullName: 'Dr. Samuel Goldstein', department: 'Economics', maxShifts: 4 },
    { id: 'INV-18', staffCode: 'PROC-118', fullName: 'Dr. Amara Nwosu', department: 'Biology', maxShifts: 4 },
    { id: 'INV-19', staffCode: 'PROC-119', fullName: 'Prof. Daniel Park', department: 'Biology', maxShifts: 4 },
    { id: 'INV-20', staffCode: 'PROC-120', fullName: 'Dr. Camille Laurent', department: 'Biology', maxShifts: 4 },
    { id: 'INV-21', staffCode: 'PROC-121', fullName: 'Prof. Martin Richter', department: 'Chemistry', maxShifts: 4 },
    { id: 'INV-22', staffCode: 'PROC-122', fullName: 'Prof. Eleanor Bennett', department: 'Humanities', maxShifts: 4 },
  ];

  const firstNames = [
    'Abebe', 'Blen', 'Dawit', 'Selamawit', 'Yonas', 'Tigist', 'Bereket', 'Hanan', 'Elias', 'Mekdes',
    'Aarav', 'Maya', 'Liam', 'Sophia', 'Noah', 'Zara', 'Ethan', 'Elena', 'Lucas', 'Chloe',
    'Mateo', 'Aria', 'Oliver', 'Nadia', 'Julian', 'Leila', 'Caleb', 'Hannah', 'Daniel', 'Amira',
  ];
  const lastNames = [
    'Tadesse', 'Kebede', 'Alemu', 'Bekele', 'Tesfaye', 'Haile', 'Mekonnen', 'Girma', 'Desta', 'Negash',
    'Patel', 'Chen', 'OConnor', 'Alvarez', 'Kowalski', 'Mensah', 'Lindqvist', 'Takahashi', 'Moreau', 'Vance',
    'Goldstein', 'Nwosu', 'Richter', 'Bennett', 'Silva', 'Haddad', 'Bergstrom', 'Kim', 'Sato', 'Mercer',
  ];

  const majorTracks: Array<{ major: string; coreIds: string[]; electiveIds: string[] }> = [
    {
      major: 'Computer Science',
      coreIds: ['CRS-02', 'CRS-03', 'CRS-04', 'CRS-05', 'CRS-06', 'CRS-07', 'CRS-08', 'CRS-11', 'CRS-12'],
      electiveIds: ['CRS-13', 'CRS-21', 'CRS-39', 'CRS-42'],
    },
    {
      major: 'Electrical Engineering',
      coreIds: ['CRS-20', 'CRS-21', 'CRS-22', 'CRS-23', 'CRS-24', 'CRS-10', 'CRS-11', 'CRS-15', 'CRS-16'],
      electiveIds: ['CRS-03', 'CRS-14', 'CRS-39'],
    },
    {
      major: 'Applied Mathematics',
      coreIds: ['CRS-10', 'CRS-11', 'CRS-12', 'CRS-13', 'CRS-14', 'CRS-42'],
      electiveIds: ['CRS-02', 'CRS-06', 'CRS-15', 'CRS-27', 'CRS-28', 'CRS-40'],
    },
    {
      major: 'Physics',
      coreIds: ['CRS-15', 'CRS-16', 'CRS-17', 'CRS-18', 'CRS-19', 'CRS-10', 'CRS-11'],
      electiveIds: ['CRS-14', 'CRS-20', 'CRS-36', 'CRS-40'],
    },
    {
      major: 'Economics',
      coreIds: ['CRS-25', 'CRS-26', 'CRS-27', 'CRS-28', 'CRS-29', 'CRS-30', 'CRS-42'],
      electiveIds: ['CRS-11', 'CRS-13', 'CRS-39', 'CRS-40', 'CRS-41'],
    },
    {
      major: 'Biomedical Sciences',
      coreIds: ['CRS-31', 'CRS-32', 'CRS-33', 'CRS-34', 'CRS-35', 'CRS-36', 'CRS-37', 'CRS-38'],
      electiveIds: ['CRS-42', 'CRS-39', 'CRS-41'],
    },
  ];

  // Respect room-type & campus capacity caps for specialized rooms
  const courseCapLimit = new Map<string, number>([
    ['CRS-02', 88], // COMPUTER_LAB (fits RM-105 95 seats)
    ['CRS-04', 86], // COMPUTER_LAB
    ['CRS-05', 84], // COMPUTER_LAB + Ground Floor (fits RM-105 95 seats)
    ['CRS-08', 54], // COMPUTER_LAB (fits RM-109 60 seats or RM-105 95)
    ['CRS-21', 68], // DRAWING_STUDIO + Ground Floor (fits RM-107 75 seats)
    ['CRS-39', 50], // Ground floor lecture on Main Campus (fits RM-110 55 seats or larger)
  ]);

  const students: Student[] = [];
  const enrollments: Enrollment[] = [];
  const courseCounts = new Map<string, number>();
  for (const c of courseTemplates) {
    courseCounts.set(c.id, 0);
  }

  const totalStudents = 420;
  for (let i = 1; i <= totalStudents; i++) {
    const id = `STU-${String(i).padStart(4, '0')}`;
    const studentNumber = `STU-2026-${String(i).padStart(3, '0')}`;
    const fn = firstNames[(i * 7 + Math.floor(rng() * 10)) % firstNames.length];
    const ln = lastNames[(i * 13 + Math.floor(rng() * 10)) % lastNames.length];
    const track = majorTracks[(i - 1) % majorTracks.length];
    const yearLevel = ((i - 1) % 4) + 1;

    students.push({
      id,
      studentNumber,
      fullName: `${fn} ${ln}`,
      major: track.major,
      yearLevel,
    });

    const picked = new Set<string>();

    // Common Freshman / Foundation Courses (320 students -> triggers Multi-Room Split across RM-101 200 + RM-102 160!)
    if (i <= 320) {
      picked.add('CRS-01');
    }
    if (i >= 150 && i <= 409) {
      picked.add('CRS-09'); // MATH-101: 260 students (splits across RM-104 180 + RM-112 135 on Science Campus!)
    }

    const corePool = [...track.coreIds];
    const targetCourses = 4;

    for (let k = corePool.length - 1; k > 0; k--) {
      const j = Math.floor(rng() * (k + 1));
      [corePool[k], corePool[j]] = [corePool[j], corePool[k]];
    }

    for (const cid of corePool) {
      if (picked.size >= targetCourses - 1) break;
      const maxForCourse = courseCapLimit.get(cid) ?? 155;
      if ((courseCounts.get(cid) ?? 0) < maxForCourse) {
        picked.add(cid);
      }
    }

    const elecPool = [...track.electiveIds];
    for (let k = elecPool.length - 1; k > 0; k--) {
      const j = Math.floor(rng() * (k + 1));
      [elecPool[k], elecPool[j]] = [elecPool[j], elecPool[k]];
    }
    for (const eid of elecPool) {
      if (picked.size >= targetCourses) break;
      const maxForCourse = courseCapLimit.get(eid) ?? 130;
      if (!picked.has(eid) && (courseCounts.get(eid) ?? 0) < maxForCourse) {
        picked.add(eid);
      }
    }

    for (const cid of picked) {
      enrollments.push({ studentId: id, courseId: cid });
      courseCounts.set(cid, (courseCounts.get(cid) ?? 0) + 1);
    }
  }

  // Ensure every course has at least 16 students
  for (let idx = 0; idx < courseTemplates.length; idx++) {
    const c = courseTemplates[idx];
    let count = courseCounts.get(c.id) ?? 0;
    let cursor = idx * 7;
    const capLimit = courseCapLimit.get(c.id) ?? 155;
    while (count < Math.min(18, capLimit)) {
      const stu = students[cursor % students.length];
      const already = enrollments.some((e) => e.studentId === stu.id && e.courseId === c.id);
      if (!already) {
        enrollments.push({ studentId: stu.id, courseId: c.id });
        count++;
        courseCounts.set(c.id, count);
      }
      cursor += 11;
    }
  }

  const courses: Course[] = courseTemplates.map((c) => ({
    ...c,
    enrolledCount: courseCounts.get(c.id) ?? 0,
  }));

  const nowIso = new Date().toISOString();
  const preferences: ExamPreference[] = [
    {
      id: 1,
      requesterName: 'Dr. Elena Rostova',
      requesterRole: 'INSTRUCTOR',
      requesterCode: 'INST-CS-01',
      courseId: 'CRS-01',
      preferredTimeslotId: 'TS-01',
      preferredRoomId: 'RM-101',
      reason: 'Large 320-student freshman cohort requires ground-floor auditorium split on Day 1 morning (2:30 LT).',
      status: 'APPROVED',
      resolutionNote: null,
      createdAt: nowIso,
    },
    {
      id: 2,
      requesterName: 'Dr. Priya Ramanathan',
      requesterRole: 'INSTRUCTOR',
      requesterCode: 'INST-CS-06',
      courseId: 'CRS-06',
      preferredTimeslotId: 'TS-05',
      preferredRoomId: null,
      reason: 'Afternoon buffer (8:00 LT) before graduate thesis defense panels.',
      status: 'APPROVED',
      resolutionNote: null,
      createdAt: nowIso,
    },
    {
      id: 3,
      requesterName: 'Prof. Henrik Lindqvist',
      requesterRole: 'INSTRUCTOR',
      requesterCode: 'INST-CS-05',
      courseId: 'CRS-05',
      preferredTimeslotId: 'TS-04',
      preferredRoomId: 'RM-105',
      reason: 'Ground-floor computer lab equipment needed on Technology Campus for practical OS exam.',
      status: 'PENDING',
      resolutionNote: null,
      createdAt: nowIso,
    },
    {
      id: 4,
      requesterName: 'Abebe Tadesse',
      requesterRole: 'STUDENT',
      requesterCode: 'STU-2026-001',
      courseId: 'CRS-02',
      preferredTimeslotId: 'TS-07',
      preferredRoomId: null,
      reason: 'Avoiding back-to-back major exams on Wednesday morning (2:30 LT).',
      status: 'PENDING',
      resolutionNote: null,
      createdAt: nowIso,
    },
    {
      id: 5,
      requesterName: 'Dr. Sofia Alvarez',
      requesterRole: 'INSTRUCTOR',
      requesterCode: 'INST-MATH-02',
      courseId: 'CRS-10',
      preferredTimeslotId: 'TS-18',
      preferredRoomId: 'RM-110',
      reason: 'Requested Humanities Room 208 on Main Campus at end of exam week.',
      status: 'REJECTED',
      resolutionNote: 'Room is on Main Campus with 55 seats; MATH-102 runs on Science Campus.',
      createdAt: nowIso,
    },
  ];

  const wellnessConfig: WellnessConfig = {
    avoidBackToBack: true,
    maxExamsPerDay: 2,
  };

  return {
    courses,
    rooms,
    timeslots,
    students,
    enrollments,
    invigilators,
    preferences,
    wellnessConfig,
  };
}
