# ExamFlow — University Exam Scheduling & Timetabling System

ExamFlow is a full-stack university exam scheduling platform built with **React + Vite + Tailwind CSS**, **Node.js + Express**, and **MySQL** (with automatic local persistence fallback when running without an external MySQL daemon).

## Core Algorithmic Engine (`server/solver/cspEngine.ts`)

- **Hard Constraints Enforced:**
  1. Zero Student Conflicts (no student scheduled for two exams in the same time slot)
  2. Zero Room Double-Booking (at most one exam per room per time slot)
  3. Room Capacity Satisfaction (`room.capacity >= course.enrolledCount`)
- **CSP Solver Heuristics:**
  - **Minimum Remaining Values (MRV)** to assign the most constrained course next
  - **Degree Heuristic** tie-breaking (highest conflict degree with unassigned courses)
  - **Forward Checking** with immediate domain pruning and early room-exhaustion detection
  - **Best-Fit Room Selection** to preserve large lecture halls for high-enrollment courses

## Setup Instructions

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` and configure your MySQL connection (optional — leave `MYSQL_HOST` empty to run immediately with the built-in seeded dataset):
   ```bash
   cp .env.example .env
   ```

3. **Initialize MySQL schema (when using MySQL):**
   ```bash
   mysql -u root -p < schema.sql
   mysql -u root -p < seed.sql
   ```
   When `MYSQL_HOST`, `MYSQL_USER`, and `MYSQL_DATABASE` are set in `.env`, the server automatically populates the full 42-course, 10-room, 18-timeslot, 360-student dataset on startup if `courses` is empty.

4. **Run the application:**
   ```bash
   npm run dev
   ```
   The app and REST API run on `http://localhost:3000`.

5. **Production build:**
   ```bash
   npm run build
   NODE_ENV=production npm start
   ```
