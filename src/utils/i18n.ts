import type { Language, PreferenceStatus, RoomType, TimeSlot } from '../types/examflow';

function to12Hour(hhmm: string): { text: string; shortText: string; hour24: number } {
  const [hRaw, mRaw] = hhmm.split(':');
  const h24 = Number(hRaw || 0);
  const mins = (mRaw || '00').padStart(2, '0');
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  return {
    text: `${h12}:${mins} ${suffix}`,
    shortText: `${h12}:${mins}`,
    hour24: h24,
  };
}

function toEthiopianHour(hhmm: string): string {
  const [hRaw, mRaw] = hhmm.split(':');
  const h24 = Number(hRaw || 0);
  const mins = (mRaw || '00').padStart(2, '0');
  let ethH = (h24 - 6 + 12) % 12;
  if (ethH === 0) ethH = 12;
  return `${ethH}:${mins}`;
}

export function formatEthiopianTime(
  startTime: string,
  endTime: string,
  lang: Language = 'en',
): string {
  const st = to12Hour(startTime);
  const en = to12Hour(endTime);
  const ethStart = toEthiopianHour(startTime);
  const ethEnd = toEthiopianHour(endTime);
  const samePeriod = st.text.slice(-2) === en.text.slice(-2);
  const stdRange = samePeriod ? `${st.shortText} – ${en.text}` : `${st.text} – ${en.text}`;

  const sessionEn =
    st.hour24 < 12 ? 'Morning Session' : st.hour24 < 17 ? 'Afternoon Session' : 'Evening Session';
  const sessionAm =
    st.hour24 < 12 ? 'የጠዋት ክፍለ ጊዜ' : st.hour24 < 17 ? 'የከሰዓት ክፍለ ጊዜ' : 'የምሽት ክፍለ ጊዜ';

  if (lang === 'am') {
    return `${sessionAm}፡ ${ethStart} – ${ethEnd} LT (${stdRange})`;
  }
  return `${sessionEn}: ${ethStart} – ${ethEnd} LT (${stdRange})`;
}

export function formatCompactEthiopianRange(startTime: string, endTime: string): string {
  const st = to12Hour(startTime);
  const en = to12Hour(endTime);
  const ethStart = toEthiopianHour(startTime);
  const ethEnd = toEthiopianHour(endTime);
  const samePeriod = st.text.slice(-2) === en.text.slice(-2);
  const stdRange = samePeriod ? `${st.shortText}–${en.text}` : `${st.text}–${en.text}`;
  return `${ethStart}–${ethEnd} LT (${stdRange})`;
}

export function formatSlotDisplay(slot: Pick<TimeSlot, 'date' | 'startTime' | 'endTime' | 'label'>, lang: Language): string {
  const datePart = slot.label.includes('·') ? slot.label.split('·')[0].trim() : slot.date;
  return `${datePart} · ${formatEthiopianTime(slot.startTime, slot.endTime, lang)}`;
}

export function translateRoomType(roomType: RoomType, lang: Language): string {
  if (lang === 'am') {
    if (roomType === 'COMPUTER_LAB') return 'የኮምፒውተር ላብ';
    if (roomType === 'DRAWING_STUDIO') return 'የንድፍ ስቱዲዮ';
    return 'የትምህርት አዳራሽ';
  }
  if (roomType === 'COMPUTER_LAB') return 'Computer Lab';
  if (roomType === 'DRAWING_STUDIO') return 'Drawing Studio';
  return 'Lecture Hall';
}

export function translatePreferenceStatus(status: PreferenceStatus, lang: Language): string {
  if (lang === 'am') {
    switch (status) {
      case 'PENDING':
        return 'በመጠባበቅ ላይ';
      case 'APPROVED':
        return 'ጸድቋል';
      case 'REJECTED':
        return 'ውድቅ ተደርጓል';
      case 'CONFLICT_OVERRIDDEN':
        return 'በግጭት ምክንያት ተለውጧል';
    }
  }
  switch (status) {
    case 'PENDING':
      return 'Pending';
    case 'APPROVED':
      return 'Approved';
    case 'REJECTED':
      return 'Rejected';
    case 'CONFLICT_OVERRIDDEN':
      return 'Overridden (Conflict)';
  }
}

export const UI_TEXT = {
  en: {
    brandSubtitle: 'Academic Timetabling',
    navOverview: 'Overview',
    navWorkspace: 'Scheduler Workspace',
    navGraph: 'Conflict Graph',
    navBenchmarks: 'Benchmarks',
    navPortal: 'Student Portal',
    launchScheduler: 'Launch Scheduler',
    subHeaderLead: 'Fall 2026 Examination Suite',
    coursesLabel: 'Courses',
    roomsLabel: 'Halls',
    studentsLabel: 'Students',
    proctorsLabel: 'Proctors',
    solvedStatus: 'Zero Conflicts',
    conflictsStatus: 'Conflicts Found',
    resetSeed: 'Reset Seed',
    resetting: 'Resetting...',

    // Hero
    heroKicker: 'Fall 2026 Examination Suite · Smart University Timetabling',
    heroTitlePrefix: 'Zero-conflict exam timetables,',
    heroTitleAccent: 'built in milliseconds.',
    heroBody:
      'Plan every exam period effortlessly without student clashes, overcrowded halls, or unfair proctor loads—automatically handling multi-room splits, campus travel spacing, ground-floor accessibility, and instant outage recovery.',
    heroOpenWorkspace: 'Open Scheduler Workspace',
    heroCheckStudent: 'Check Student Timetable',
    heroHealthTitle: 'Live Schedule Health',
    heroHealthSub: 'Fall 2026 Final Period · Multi-Campus Active',
    heroHealthyBadge: '0 Conflicts',
    heroAttentionBadge: 'Needs Review',
    heroUtilizationLabel: 'Room Utilization',
    heroSolveSpeedLabel: 'Solver Runtime',
    heroFatigueLabel: 'Back-to-Back Clashes',
    heroHonoredLabel: 'Requests Honored',
    heroCapsHeading: 'Seven Real-World Safeguards Built In',
    heroCapsSub:
      'Every timetable obeys strict student, campus, accessibility, and proctor constraints before publication.',

    // Workspace & Repair
    wsTitle: 'Coordinator Operations Workspace',
    wsTabGrid: 'Exam Grid',
    wsTabMatrix: 'Room Matrix',
    wsTabCourses: 'Courses',
    wsTabRooms: 'Rooms & Campuses',
    wsTabProctors: 'Proctors',
    wsRunSolver: 'Run CSP Solver',
    wsRunningSolver: 'Solving...',
    wsEmergencyRepair: 'Emergency Repair',
    wsRequestsQueue: 'User Requests',
    wsProctorSummary: 'Proctor Workload',
    wsExportCsv: 'Export CSV',
    wsExportIcs: 'Export ICS',
    wsRescheduledBadge: 'Rescheduled',
    wsLockedBadge: 'Locked',
    wsSplitBadge: 'Multi-Room Split',
    wsGroundFloor: 'Ground Floor',
    wsWellnessAvoidB2B: 'Avoid Back-to-Back Exams',
    wsWellnessMaxPerDay: 'Max Exams / Day',

    // Repair modal
    repairTitle: 'Emergency Outage & Minimal-Disruption Repair',
    repairSubtitle:
      'Mark unavailable rooms, entire buildings, or closed time slots. Unaffected exams stay locked while only impacted exams are relocated cleanly.',
    repairRoomsLabel: 'Unavailable Rooms',
    repairBuildingsLabel: 'Unavailable Buildings (Full Wing Closure)',
    repairSlotsLabel: 'Unavailable Time Slots',
    repairReasonLabel: 'Outage Reason',
    repairRunBtn: 'Run Minimal-Disruption Repair',
    repairCancelBtn: 'Cancel',

    // Student Portal
    portalTitle: 'Student & Instructor Examination Portal',
    portalSubtitle:
      'Look up your personalized examination timetable, assigned campus building, room, anti-cheat seat number, and submit preferred exam slot requests.',
    portalLookupLabel: 'Student ID or Name',
    portalLookupPlaceholder: 'e.g., STU001 or Abebe',
    portalFindBtn: 'View Exam Slip',
    portalPrintSlip: 'Print Official Exam Slip',
    portalDownloadIcs: 'Add to Calendar (.ics)',
    portalDownloadCsv: 'Download CSV',
    portalSlipHeading: 'Official University Examination Slip',
    portalSlipTerm: 'Fall 2026 Semester Finals · Verified Conflict-Free',
    portalStudentLabel: 'Student',
    portalMajorLabel: 'Department / Major',
    portalTotalExamsLabel: 'Scheduled Exams',
    portalColCourse: 'Course',
    portalColDateSession: 'Date & Ethiopian Local Time',
    portalColCampusRoom: 'Campus, Building & Room',
    portalColSeat: 'Seat Number',
    portalColProctor: 'Invigilator',
    portalColStatus: 'Status',
    portalRequestTitle: 'Submit Exam Time Preference',
    portalRequestSub:
      'Instructors and students can request a preferred exam session or room. The solver honors approved requests whenever hard constraints allow.',
    portalTrackerTitle: 'Request Status Tracker',
    portalStatusScheduled: 'Scheduled',
    portalStatusRescheduled: 'Rescheduled',
    portalStatusGroundFloor: 'Accessible Ground Floor',

    // Quick Guide & Demo Mode
    quickGuide: 'Quick Guide',
    demoModeLabel: 'Demo View Mode',
    demoAdmin: 'Admin Coordinator',
    demoInstructor: 'Instructor',
    demoStudent: 'Student (STU001)',
    guideKicker: 'Interactive 3-Step Walkthrough',
    guideTitle: 'How ExamFlow Solves University Timetabling',
    guideSubtitle: 'Explore the live TiDB / MySQL dataset across scheduling, conflict analysis, and student portals.',
    guideStep1Title: 'Auto-Generate Clash-Free Schedules',
    guideStep1Summary: 'Run Backtracking Search with MRV, Degree Ordering, and Forward Checking to schedule all 42 courses in milliseconds.',
    guideStep1Detail: 'Automatically splits large 320+ cohorts across parallel halls, assigns balanced proctor shifts, honors approved requests, and protects student wellness spacing.',
    guideStep1Cta: 'Open Scheduler Workspace',
    guideStep2Title: 'Inspect Conflict Graph & Heatmap',
    guideStep2Summary: 'Explore shared student enrollments as weighted edges in the interactive Conflict Graph and 2D Adjacency Matrix.',
    guideStep2Detail: 'Zoom into course clusters, hover matrix cells to count overlapping students, and compare MRV+FC speed against naive backtracking.',
    guideStep2Cta: 'Inspect Conflict Graph',
    guideStep3Title: 'Test Outage Repair & Student Slips',
    guideStep3Summary: 'Simulate a building or room outage with Minimal-Disruption Repair, or preview personalized student PDF slips.',
    guideStep3Detail: 'Relocates only impacted exams while locking unaffected courses in place, and generates printable Ethiopian Local Time slips with seat codes.',
    guideStep3Cta: 'Open Student & Faculty Portal',
    graphTitle: 'Conflict Graph & Adjacency Matrix',
    graphSubtitle: 'Nodes represent exams; weighted edges indicate shared enrolled students that cannot overlap in time.',
    benchTitle: 'Algorithm & Benchmarks',
    benchSubtitle: 'Live comparison between Naive Backtracking and Forward Checking + MRV + Degree Heuristic + Best-Fit Room Selection.',
  },
  am: {
    brandSubtitle: 'የዩኒቨርሲቲ የፈተና መርሐግብር',
    navOverview: 'አጠቃላይ እይታ',
    navWorkspace: 'የመርሐግብር መቆጣጠሪያ',
    navGraph: 'የግጭት ግራፍ',
    navBenchmarks: 'የአፈጻጸም መለኪያ',
    navPortal: 'የተማሪዎች መግቢያ',
    launchScheduler: 'መርሐግብር ክፈት',
    subHeaderLead: 'የ2026 መጸው የፈተና መርሐግብር',
    coursesLabel: 'ኮርሶች',
    roomsLabel: 'አዳራሾች',
    studentsLabel: 'ተማሪዎች',
    proctorsLabel: 'ፈታኞች',
    solvedStatus: 'ያለ ግጭት ተፈቷል',
    conflictsStatus: 'ግጭቶች ተገኝተዋል',
    resetSeed: 'ውሂብ ዳግም አስጀምር',
    resetting: 'በማስጀመር ላይ...',

    // Hero
    heroKicker: 'የ2026 መጸው የፈተና ስርዓት · ብልህ የዩኒቨርሲቲ መርሐግብር',
    heroTitlePrefix: 'ያለ ግጭት የተዘጋጀ የፈተና ሰንጠረዥ፣',
    heroTitleAccent: 'በሚሊሰከንዶች ውስጥ።',
    heroBody:
      'ያለ ተማሪዎች ግጭት፣ ያለ አዳራሽ መጨናነቅ እና በፍትሐዊ የፈታኝ ስርጭት የፈተና መርሐግብሮችን በቀላሉ ያዘጋጁ። ትላልቅ ክፍሎችን መከፋፈል፣ የካምፓስ ርቀት፣ የምድር ወለል ተደራሽነት እና የአደጋ ጊዜ ማስተካከያዎችን በራሱ ያከናውናል።',
    heroOpenWorkspace: 'የመርሐግብር መቆጣጠሪያውን ክፈት',
    heroCheckStudent: 'የተማሪ የፈተና ሰንጠረዥ ይመልከቱ',
    heroHealthTitle: 'የሰንጠረዡ ቀጥታ ሁኔታ',
    heroHealthSub: 'የ2026 መጸው ማጠቃለያ · ሁሉም ካምፓሶች ንቁ ናቸው',
    heroHealthyBadge: '0 ግጭቶች',
    heroAttentionBadge: 'ማስተካከያ ይፈልጋል',
    heroUtilizationLabel: 'የአዳራሽ አጠቃቀም',
    heroSolveSpeedLabel: 'የመፍቻ ፍጥነት',
    heroFatigueLabel: 'ተከታታይ ፈተናዎች',
    heroHonoredLabel: 'የተከበሩ ጥያቄዎች',
    heroCapsHeading: 'ሰባት ዋና የዩኒቨርሲቲ ችግር ፈቺ ባህሪያት',
    heroCapsSub:
      'ማንኛውም መርሐግብር ከመታተሙ በፊት የተማሪ፣ የካምፓስ፣ የተደራሽነት እና የፈታኝ ህጎችን በጥብቅ ያከብራል።',

    // Workspace & Repair
    wsTitle: 'የአስተባባሪ የመርሐግብር መቆጣጠሪያ',
    wsTabGrid: 'የፈተና ሰንጠረዥ',
    wsTabMatrix: 'የአዳራሽ ማትሪክስ',
    wsTabCourses: 'ኮርሶች',
    wsTabRooms: 'አዳራሾች እና ካምፓሶች',
    wsTabProctors: 'ፈታኞች',
    wsRunSolver: 'ሰንጠረዡን አስላ',
    wsRunningSolver: 'በማስላት ላይ...',
    wsEmergencyRepair: 'የአደጋ ጊዜ ጥገና',
    wsRequestsQueue: 'የተጠቃሚ ጥያቄዎች',
    wsProctorSummary: 'የፈታኞች የስራ ጫና',
    wsExportCsv: 'CSV አውርድ',
    wsExportIcs: 'ICS አውርድ',
    wsRescheduledBadge: 'እንደገና ተመድቧል',
    wsLockedBadge: 'ተቆልፏል',
    wsSplitBadge: 'በብዙ ክፍል የተከፈለ',
    wsGroundFloor: 'ምድር ወለል',
    wsWellnessAvoidB2B: 'ተከታታይ ፈተናዎችን አስቀር',
    wsWellnessMaxPerDay: 'ከፍተኛ ፈተና / ቀን',

    // Repair modal
    repairTitle: 'የአደጋ ጊዜ መቋረጥ እና አነስተኛ ለውጥ ጥገና',
    repairSubtitle:
      'የማይገኙ አዳራሾችን፣ ሙሉ ህንጻዎችን ወይም የተዘጉ ሰዓታትን ይምረጡ። ያልተነኩ ፈተናዎች እንደተቆለፉ ቆይተው የተጎዱት ብቻ በንጽህና ይቀየራሉ።',
    repairRoomsLabel: 'የማይገኙ አዳራሾች',
    repairBuildingsLabel: 'የማይገኙ ህንጻዎች (ሙሉ ህንጻ)',
    repairSlotsLabel: 'የማይገኙ የጊዜ ሰሌዳዎች',
    repairReasonLabel: 'የመቋረጥ ምክንያት',
    repairRunBtn: 'የአደጋ ጊዜ ጥገና አስኪድ',
    repairCancelBtn: 'ይቅር',

    // Student Portal
    portalTitle: 'የተማሪዎች እና መምህራን የፈተና መግቢያ',
    portalSubtitle:
      'የግል የፈተና ሰንጠረዥዎን፣ ካምፓስን፣ ህንጻውን፣ አዳራሹን እና የመቀመጫ ቁጥርዎን ይመልከቱ፤ እንዲሁም የፈተና ሰዓት ምርጫዎን ያቅርቡ።',
    portalLookupLabel: 'የተማሪ መለያ ወይም ስም',
    portalLookupPlaceholder: 'ምሳሌ፡ STU001 ወይም Abebe',
    portalFindBtn: 'የፈተና ካርድ አሳይ',
    portalPrintSlip: 'የፈተና ካርድ አትም (PDF)',
    portalDownloadIcs: 'ወደ ካላንደር ጨምር (.ics)',
    portalDownloadCsv: 'CSV አውርድ',
    portalSlipHeading: 'ኦፊሴላዊ የዩኒቨርሲቲ የፈተና መግቢያ ካርድ',
    portalSlipTerm: 'የ2026 መጸው ማጠቃለያ ፈተናዎች · ከግጭት ነጻ የተረጋገጠ',
    portalStudentLabel: 'ተማሪ',
    portalMajorLabel: 'ትምህርት ክፍል',
    portalTotalExamsLabel: 'የተመደቡ ፈተናዎች',
    portalColCourse: 'ኮርስ',
    portalColDateSession: 'ቀን እና የኢትዮጵያ ሰዓት',
    portalColCampusRoom: 'ካምፓስ፣ ህንጻ እና አዳራሽ',
    portalColSeat: 'የመቀመጫ ቁጥር',
    portalColProctor: 'ፈታኝ',
    portalColStatus: 'ሁኔታ',
    portalRequestTitle: 'የፈተና ሰዓት ምርጫ አቅርብ',
    portalRequestSub:
      'መምህራን እና ተማሪዎች የሚመርጡትን የፈተና ሰዓት ወይም አዳራሽ መጠየቅ ይችላሉ። የጸደቁ ጥያቄዎች ግጭት ከሌላቸው ቅድሚያ ይሰጣቸዋል።',
    portalTrackerTitle: 'የጥያቄዎች ሁኔታ መከታተያ',
    portalStatusScheduled: 'ተመድቧል',
    portalStatusRescheduled: 'እንደገና ተመድቧል',
    portalStatusGroundFloor: 'ምድር ወለል ተደራሽ',

    // Quick Guide & Demo Mode
    quickGuide: 'ፈጣን መመሪያ',
    demoModeLabel: 'የማሳያ እይታ',
    demoAdmin: 'አስተባባሪ',
    demoInstructor: 'መምህር',
    demoStudent: 'ተማሪ (STU001)',
    guideKicker: 'ባለ 3-ደረጃ አጭር መመሪያ',
    guideTitle: 'ExamFlow የዩኒቨርሲቲ ፈተናዎችን እንዴት እንደሚያስተባብር',
    guideSubtitle: 'በቀጥታ ከTiDB / MySQL ጋር የተገናኘውን መርሐግብር፣ የግጭት ግራፍ እና የተማሪ ፖርታል ይመልከቱ።',
    guideStep1Title: 'ያለ ግጭት መርሐግብር በራስ-ሰር ይፍጠሩ',
    guideStep1Summary: 'ሁሉንም 42 ኮርሶች በሚሊሰከንዶች ውስጥ ለመመደብ MRV፣ Degree Ordering እና Forward Checking ይጠቀሙ።',
    guideStep1Detail: 'ትላልቅ ክፍሎችን በብዙ አዳራሾች ይከፍላል፣ የፈታኞችን ስራ በእኩል ያከፋፍላል፣ የጸደቁ ጥያቄዎችን ያከብራል እንዲሁም የተማሪ እረፍትን ይጠብቃል።',
    guideStep1Cta: 'መቆጣጠሪያውን ክፈት',
    guideStep2Title: 'የግጭት ግራፍ እና ማትሪክስ ይመርምሩ',
    guideStep2Summary: 'የተማሪዎችን የጋራ ኮርስ ግጭቶች በይነተገናኝ ግራፍ እና ባለ 2D ማትሪክስ ውስጥ ይመልከቱ።',
    guideStep2Detail: 'የኮርስ ቡድኖችን ያጉሉ፣ የተጋሩ ተማሪዎችን ቁጥር በማትሪክሱ ላይ ይመልከቱ እና የመፍቻ ፍጥነቱን ያነጻጽሩ።',
    guideStep2Cta: 'የግጭት ግራፉን ክፈት',
    guideStep3Title: 'የአደጋ ጊዜ ጥገና እና የተማሪ ካርድ ይሞክሩ',
    guideStep3Summary: 'አዳራሽ ወይም ህንጻ ሲዘጋ በአነስተኛ ለውጥ ያስተካክሉ፤ የተማሪ የፈተና ካርድንም በPDF ያትሙ።',
    guideStep3Detail: 'ያልተነኩ ፈተናዎችን እንደተቆለፉ አስቀምጦ የተጎዱትን ብቻ ያዛውራል፤ ተማሪዎችም የኢትዮጵያ ሰዓትና መቀመጫ ቁጥራቸውን ያገኛሉ።',
    guideStep3Cta: 'የተማሪ ፖርታል ክፈት',
    graphTitle: 'የግጭት ግራፍ እና የጎረቤት ማትሪክስ',
    graphSubtitle: 'ክቦች ፈተናዎችን ይወክላሉ፤ መስመሮች በአንድ ሰዓት መገናኘት የማይችሉ የጋራ ተማሪዎችን ያሳያሉ።',
    benchTitle: 'አልጎሪዝም እና የፍጥነት መለኪያዎች',
    benchSubtitle: 'በNaive Backtracking እና Forward Checking + MRV + Best-Fit አዳራሽ ምርጫ መካከል ያለ ቀጥታ ንጽጽር።',
  },
} as const;
