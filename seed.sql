-- ExamFlow MySQL Seed Script (Sample Starter Data)
-- Note: Running `npm run seed` executes the full 42-course, 10-room, 360-student generator against MySQL or local store.

USE examflow;

INSERT INTO users (email, full_name, role, external_id) VALUES
  ('coordinator@university.edu', 'Dr. Clara Henderson', 'admin', 'ADMIN-01'),
  ('erostova@university.edu', 'Dr. Elena Rostova', 'instructor', 'INST-CS-01'),
  ('stu-2026-001@university.edu', 'Aarav Patel', 'student', 'STU-0001')
ON DUPLICATE KEY UPDATE full_name = VALUES(full_name);

INSERT INTO rooms (id, name, building, capacity, has_computers) VALUES
  ('RM-101', 'Main Auditorium A', 'Central Hall', 240, 0),
  ('RM-102', 'Engineering Lecture Hall', 'Turing Wing', 180, 0),
  ('RM-103', 'Science Amphitheater', 'Curie Hall', 150, 0),
  ('RM-104', 'North Hall 201', 'North Campus', 120, 0),
  ('RM-105', 'CS Lab Pavilion 1', 'Turing Wing', 95, 1),
  ('RM-106', 'Founders Hall 304', 'Central Hall', 80, 0),
  ('RM-107', 'Mathematics Seminar 102', 'Euler Annex', 65, 0),
  ('RM-108', 'Biomedical Studio 110', 'Curie Hall', 55, 0),
  ('RM-109', 'CS Lab Pavilion 2', 'Turing Wing', 45, 1),
  ('RM-110', 'Humanities Room 208', 'West Quad', 38, 0)
ON DUPLICATE KEY UPDATE capacity = VALUES(capacity);
