import dotenv from 'dotenv';
dotenv.config();

import { store } from './store.ts';

async function main() {
  console.log('Seeding ExamFlow database...');
  const dataset = await store.resetToSeed();
  console.log(
    `Seeded ${dataset.courses.length} courses, ${dataset.rooms.length} rooms, ${dataset.timeslots.length} timeslots, ${dataset.students.length} students, and ${dataset.enrollments.length} enrollments.`,
  );
  if (dataset.lastSolverMetrics) {
    console.log(
      `Initial CSP schedule solved in ${dataset.lastSolverMetrics.solveTimeMs} ms (${dataset.lastSolverMetrics.conflictCount} conflicts, ${dataset.lastSolverMetrics.roomUtilizationPct}% room utilization).`,
    );
  }
  process.exit(0);
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
