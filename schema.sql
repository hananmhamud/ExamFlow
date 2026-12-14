-- ExamFlow University Exam Scheduling & Timetabling Schema (MySQL 8.0+)
-- Normalized relational schema with foreign key constraints and performance indexes

CREATE DATABASE IF NOT EXISTS examflow CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE examflow;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  full_name VARCHAR(255) NOT NULL,
  role ENUM('admin', 'instructor', 'student') NOT NULL DEFAULT 'student',
  external_id VARCHAR(64) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS courses (
  id VARCHAR(32) PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  title VARCHAR(255) NOT NULL,
  department VARCHAR(120) NOT NULL,
  campus VARCHAR(120) NOT NULL DEFAULT 'Main Campus',
  instructor VARCHAR(255) NOT NULL,
  enrolled_count INT NOT NULL DEFAULT 0,
  duration_minutes INT NOT NULL DEFAULT 150,
  required_room_type ENUM('ANY', 'LECTURE_HALL', 'COMPUTER_LAB', 'DRAWING_STUDIO') NOT NULL DEFAULT 'ANY',
  requires_ground_floor TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rooms (
  id VARCHAR(32) PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE,
  building VARCHAR(120) NOT NULL,
  campus VARCHAR(120) NOT NULL DEFAULT 'Main Campus',
  capacity INT NOT NULL,
  room_type ENUM('LECTURE_HALL', 'COMPUTER_LAB', 'DRAWING_STUDIO') NOT NULL DEFAULT 'LECTURE_HALL',
  is_ground_floor TINYINT(1) NOT NULL DEFAULT 0,
  has_computers TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_room_capacity CHECK (capacity > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS timeslots (
  id VARCHAR(32) PRIMARY KEY,
  exam_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  label VARCHAR(120) NOT NULL,
  ethiopian_label VARCHAR(160) NULL,
  day_index INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_timeslot_window (exam_date, start_time, end_time)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS students (
  id VARCHAR(32) PRIMARY KEY,
  student_number VARCHAR(32) NOT NULL UNIQUE,
  full_name VARCHAR(255) NOT NULL,
  major VARCHAR(120) NOT NULL,
  year_level INT NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS invigilators (
  id VARCHAR(32) PRIMARY KEY,
  staff_code VARCHAR(32) NOT NULL UNIQUE,
  full_name VARCHAR(255) NOT NULL,
  department VARCHAR(120) NOT NULL,
  max_shifts INT NOT NULL DEFAULT 4,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_invigilator_max_shifts CHECK (max_shifts > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS enrollments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id VARCHAR(32) NOT NULL,
  course_id VARCHAR(32) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_student_course (student_id, course_id),
  INDEX idx_enrollments_course (course_id),
  INDEX idx_enrollments_student (student_id),
  CONSTRAINT fk_enrollments_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_enrollments_course
    FOREIGN KEY (course_id) REFERENCES courses(id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS exam_schedules (
  id INT AUTO_INCREMENT PRIMARY KEY,
  course_id VARCHAR(32) NOT NULL,
  timeslot_id VARCHAR(32) NOT NULL,
  room_id VARCHAR(32) NOT NULL,
  invigilator_id VARCHAR(32) NULL,
  assigned_seats INT NOT NULL DEFAULT 0,
  student_range_start INT NOT NULL DEFAULT 1,
  student_range_end INT NOT NULL DEFAULT 1,
  is_pinned TINYINT(1) NOT NULL DEFAULT 0,
  assigned_by ENUM('csp_solver', 'manual', 'repair') NOT NULL DEFAULT 'csp_solver',
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_course_room (course_id, room_id),
  UNIQUE KEY uq_room_timeslot (room_id, timeslot_id),
  INDEX idx_schedule_timeslot (timeslot_id),
  INDEX idx_schedule_invigilator (invigilator_id),
  CONSTRAINT fk_schedule_course
    FOREIGN KEY (course_id) REFERENCES courses(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_schedule_timeslot
    FOREIGN KEY (timeslot_id) REFERENCES timeslots(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_schedule_room
    FOREIGN KEY (room_id) REFERENCES rooms(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_schedule_invigilator
    FOREIGN KEY (invigilator_id) REFERENCES invigilators(id)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS exam_preferences (
  id INT AUTO_INCREMENT PRIMARY KEY,
  requester_name VARCHAR(255) NOT NULL,
  requester_role ENUM('INSTRUCTOR', 'STUDENT') NOT NULL,
  requester_code VARCHAR(64) NOT NULL,
  course_id VARCHAR(32) NOT NULL,
  preferred_timeslot_id VARCHAR(32) NOT NULL,
  preferred_room_id VARCHAR(32) NULL,
  reason TEXT NOT NULL,
  status ENUM('PENDING', 'APPROVED', 'REJECTED', 'CONFLICT_OVERRIDDEN') NOT NULL DEFAULT 'PENDING',
  resolution_note TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_pref_status (status),
  INDEX idx_pref_course (course_id),
  CONSTRAINT fk_pref_course
    FOREIGN KEY (course_id) REFERENCES courses(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_pref_timeslot
    FOREIGN KEY (preferred_timeslot_id) REFERENCES timeslots(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_pref_room
    FOREIGN KEY (preferred_room_id) REFERENCES rooms(id)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;
