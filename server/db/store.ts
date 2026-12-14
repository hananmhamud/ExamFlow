import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import type {
  Course,
  Enrollment,
  ExamFlowDataset,
  ExamPreference,
  ExamPreferenceView,
  Invigilator,
  PreferenceRole,
  PreferenceStatus,
  Room,
  RoomAllocation,
  RoomType,
  RequiredRoomType,
  ScheduledExam,
  SolverMetrics,
  Student,
  TimeSlot,
  WellnessConfig,
} from '../../src/types/examflow.ts';
import {
  checkPreferenceCompatibility,
  DEFAULT_WELLNESS_CONFIG,
  getExamAllocations,
  hydrateAllocationStudentRanges,
  solveScheduleCSP,
  validateSchedule,
} from '../solver/cspEngine.ts';
import { createRealisticSeedData } from './seedData.ts';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'examflow-db.json');

interface MysqlConnectionConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  sslRequired: boolean;
  rejectUnauthorized: boolean;
  strictVerifyExplicit: boolean;
  provider: 'tidb' | 'mysql';
}

function parseSslSetting(
  raw: string,
  host: string,
): { sslRequired: boolean; rejectUnauthorized: boolean; strictVerifyExplicit: boolean } {
  const normalized = raw.trim().toUpperCase();
  const isTiDb = host.toLowerCase().includes('tidbcloud.com');

  if (normalized === 'DISABLED' || normalized === 'FALSE' || normalized === '0' || normalized === 'OFF') {
    return isTiDb
      ? { sslRequired: true, rejectUnauthorized: true, strictVerifyExplicit: false }
      : { sslRequired: false, rejectUnauthorized: true, strictVerifyExplicit: false };
  }
  if (normalized === 'SKIP_VERIFY' || normalized === 'SELF_SIGNED' || normalized === 'ALLOW_SELF_SIGNED') {
    return { sslRequired: true, rejectUnauthorized: false, strictVerifyExplicit: false };
  }
  if (normalized === 'VERIFY_CA' || normalized === 'VERIFY_IDENTITY') {
    return { sslRequired: true, rejectUnauthorized: true, strictVerifyExplicit: true };
  }
  if (
    normalized === 'REQUIRED' ||
    normalized === 'TRUE' ||
    normalized === '1' ||
    normalized === 'TLS' ||
    isTiDb
  ) {
    return { sslRequired: true, rejectUnauthorized: true, strictVerifyExplicit: false };
  }
  return { sslRequired: false, rejectUnauthorized: true, strictVerifyExplicit: false };
}

function isSelfSignedTlsError(err: unknown): boolean {
  const visited = new Set<unknown>();
  let current: unknown = err;
  while (current && typeof current === 'object' && !visited.has(current)) {
    visited.add(current);
    const rec = current as { code?: unknown; message?: unknown; cause?: unknown };
    const code = typeof rec.code === 'string' ? rec.code.toUpperCase() : '';
    const message = typeof rec.message === 'string' ? rec.message : '';
    if (
      code === 'HANDSHAKE_SSL_ERROR' ||
      code === 'SELF_SIGNED_CERT_IN_CHAIN' ||
      code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
      code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
      code === 'CERT_UNTRUSTED' ||
      /self[- ]signed certificate|unable to verify the first certificate|unable to get local issuer certificate/i.test(
        message,
      )
    ) {
      return true;
    }
    current = rec.cause;
  }
  return false;
}

function isTransientConnectionError(err: unknown): boolean {
  const visited = new Set<unknown>();
  let current: unknown = err;
  while (current && typeof current === 'object' && !visited.has(current)) {
    visited.add(current);
    const rec = current as { code?: unknown; message?: unknown; cause?: unknown };
    const code = typeof rec.code === 'string' ? rec.code.toUpperCase() : '';
    const message = typeof rec.message === 'string' ? rec.message : '';
    if (
      code === 'PROTOCOL_CONNECTION_LOST' ||
      code === 'PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR' ||
      code === 'PROTOCOL_PACKETS_OUT_OF_ORDER' ||
      code === 'ECONNRESET' ||
      code === 'EPIPE' ||
      code === 'ETIMEDOUT' ||
      code === 'ER_CLIENT_INTERACTION_TIMEOUT' ||
      /connection lost|closed state|socket hang up|read ECONNRESET/i.test(message)
    ) {
      return true;
    }
    current = rec.cause;
  }
  return false;
}

function parseMysqlConfig(): MysqlConnectionConfig | null {
  const host = (process.env.MYSQL_HOST || '').trim();
  const user = (process.env.MYSQL_USER || '').trim();
  const database = (process.env.MYSQL_DATABASE || '').trim();

  // Prioritize explicit MYSQL_* variables so switching providers overrides any stale URI
  if (host && user) {
    const isTiDb = host.toLowerCase().includes('tidbcloud.com');
    const ssl = parseSslSetting(process.env.MYSQL_SSL || '', host);
    return {
      host,
      port: Number((process.env.MYSQL_PORT || '').trim() || (isTiDb ? '4000' : '3306')),
      user,
      password: process.env.MYSQL_PASSWORD || '',
      database: database || 'examflow',
      sslRequired: ssl.sslRequired,
      rejectUnauthorized: ssl.rejectUnauthorized,
      strictVerifyExplicit: ssl.strictVerifyExplicit,
      provider: isTiDb ? 'tidb' : 'mysql',
    };
  }

  const uri = (process.env.DATABASE_URL || process.env.MYSQL_URL || '').trim();
  if (uri && /^mysqls?:\/\//i.test(uri)) {
    try {
      const parsed = new URL(uri);
      const parsedHost = parsed.hostname;
      const isTiDb = parsedHost.toLowerCase().includes('tidbcloud.com');
      const sslRaw =
        parsed.searchParams.get('ssl-mode') ||
        parsed.searchParams.get('sslmode') ||
        parsed.searchParams.get('ssl') ||
        process.env.MYSQL_SSL ||
        '';
      const ssl = parseSslSetting(sslRaw, parsedHost);
      return {
        host: parsedHost,
        port: Number(parsed.port || (isTiDb ? '4000' : '3306')),
        user: decodeURIComponent(parsed.username),
        password: decodeURIComponent(parsed.password),
        database: parsed.pathname.replace(/^\//, '') || database || 'examflow',
        sslRequired: ssl.sslRequired,
        rejectUnauthorized: ssl.rejectUnauthorized,
        strictVerifyExplicit: ssl.strictVerifyExplicit,
        provider: isTiDb ? 'tidb' : 'mysql',
      };
    } catch {
      // Malformed URI ignored
    }
  }

  return null;
}

class ExamFlowStore {
  private pool: mysql.Pool | null = null;
  private cache: ExamFlowDataset | null = null;
  private coordinatorAuthHash: string | null = null;
  private mysqlActive = false;
  private mysqlSslActive = false;
  private sslAllowSelfSigned = false;
  private mysqlProvider: 'tidb' | 'mysql' | 'local' = 'local';
  private initialized = false;
  private schemaReady = false;

  private isMysqlConfigured(): boolean {
    return parseMysqlConfig() !== null;
  }

  getDatabaseStatus(): { engine: 'mysql' | 'local'; tlsEncrypted: boolean; provider: 'tidb' | 'mysql' | 'local' } {
    return {
      engine: this.mysqlActive ? 'mysql' : 'local',
      tlsEncrypted: this.mysqlSslActive,
      provider: this.mysqlActive ? this.mysqlProvider : 'local',
    };
  }

  private buildSslOptions(cfg: MysqlConnectionConfig): mysql.SslOptions | undefined {
    if (!cfg.sslRequired) return undefined;
    return {
      minVersion: 'TLSv1.2',
      rejectUnauthorized: this.sslAllowSelfSigned ? false : cfg.rejectUnauthorized,
    };
  }

  private async ensureDatabaseExistsIfMissing(cfg: MysqlConnectionConfig): Promise<void> {
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(cfg.database)) return;
    const bootstrapConn = await mysql.createConnection({
      host: cfg.host,
      port: cfg.port,
      user: cfg.user,
      password: cfg.password,
      ssl: this.buildSslOptions(cfg),
      connectTimeout: 15_000,
    });
    try {
      await bootstrapConn.query(
        `CREATE DATABASE IF NOT EXISTS \`${cfg.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
      );
    } finally {
      await bootstrapConn.end();
    }
  }

  private async ensureMysqlPool(): Promise<mysql.Pool> {
    if (!this.pool) {
      const cfg = parseMysqlConfig();
      if (!cfg) {
        throw new Error('MySQL is not configured');
      }
      this.pool = mysql.createPool({
        host: cfg.host,
        port: cfg.port,
        user: cfg.user,
        password: cfg.password,
        database: cfg.database,
        ssl: this.buildSslOptions(cfg),
        connectTimeout: 15_000,
        waitForConnections: true,
        connectionLimit: 10,
        maxIdle: 4,
        idleTimeout: 60_000,
        enableKeepAlive: true,
        keepAliveInitialDelay: 10_000,
      });
    }
    return this.pool;
  }

  private async resetMysqlPool(): Promise<void> {
    await this.pool?.end().catch(() => {});
    this.pool = null;
  }

  async checkDatabaseHealth(): Promise<{
    engine: 'mysql' | 'local';
    provider: 'tidb' | 'mysql' | 'local';
    tlsEncrypted: boolean;
    healthy: boolean;
  }> {
    await this.init();
    if (this.isMysqlConfigured() && !this.mysqlActive) {
      this.initialized = false;
      this.schemaReady = false;
      await this.init();
    }

    if (this.mysqlActive) {
      try {
        const pool = await this.ensureMysqlPool();
        await pool.query('SELECT 1');
        return {
          engine: 'mysql',
          provider: this.mysqlProvider,
          tlsEncrypted: this.mysqlSslActive,
          healthy: true,
        };
      } catch (err) {
        if (isTransientConnectionError(err)) {
          try {
            await this.resetMysqlPool();
            const pool = await this.ensureMysqlPool();
            await pool.query('SELECT 1');
            return {
              engine: 'mysql',
              provider: this.mysqlProvider,
              tlsEncrypted: this.mysqlSslActive,
              healthy: true,
            };
          } catch {
            // Fall through to degraded
          }
        }
        return {
          engine: 'mysql',
          provider: this.mysqlProvider,
          tlsEncrypted: this.mysqlSslActive,
          healthy: false,
        };
      }
    }

    return {
      engine: 'local',
      provider: 'local',
      tlsEncrypted: false,
      healthy: true,
    };
  }

  private async ensureColumnExists(
    pool: mysql.Pool,
    table: 'courses' | 'rooms' | 'timeslots',
    column: string,
    definition: string,
  ): Promise<void> {
    const allowedTables = new Set(['courses', 'rooms', 'timeslots']);
    if (!allowedTables.has(table) || !/^[a-z0-9_]+$/i.test(column)) {
      throw new Error('Invalid schema identifier');
    }
    const [cols] = await pool.query<mysql.RowDataPacket[]>(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, [column]);
    if (cols.length === 0) {
      await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    }
  }

  private async ensureMysqlSchema(pool: mysql.Pool): Promise<void> {
    if (this.schemaReady) return;

    const requiredTables = [
      'courses',
      'rooms',
      'timeslots',
      'students',
      'invigilators',
      'enrollments',
      'exam_schedules',
      'exam_preferences',
      'app_settings',
    ];

    const [existingTables] = await pool.query<mysql.RowDataPacket[]>(
      `SELECT TABLE_NAME AS tableName FROM information_schema.tables WHERE table_schema = DATABASE()`,
    );
    const existingSet = new Set(existingTables.map((r) => String(r.tableName).toLowerCase()));
    const allTablesExist = requiredTables.every((t) => existingSet.has(t));

    if (allTablesExist) {
      const [colRows] = await pool.query<mysql.RowDataPacket[]>(
        `SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName
         FROM information_schema.columns
         WHERE table_schema = DATABASE()
           AND (
             (TABLE_NAME = 'courses' AND COLUMN_NAME = 'campus') OR
             (TABLE_NAME = 'rooms' AND COLUMN_NAME = 'campus') OR
             (TABLE_NAME = 'timeslots' AND COLUMN_NAME = 'ethiopian_label')
           )`,
      );
      if (colRows.length >= 3) {
        this.schemaReady = true;
        return;
      }
    }

    const ddlStatements = [
      `CREATE TABLE IF NOT EXISTS courses (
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
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
      `CREATE TABLE IF NOT EXISTS rooms (
        id VARCHAR(32) PRIMARY KEY,
        name VARCHAR(120) NOT NULL UNIQUE,
        building VARCHAR(120) NOT NULL,
        campus VARCHAR(120) NOT NULL DEFAULT 'Main Campus',
        capacity INT NOT NULL,
        room_type ENUM('LECTURE_HALL', 'COMPUTER_LAB', 'DRAWING_STUDIO') NOT NULL DEFAULT 'LECTURE_HALL',
        is_ground_floor TINYINT(1) NOT NULL DEFAULT 0,
        has_computers TINYINT(1) NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
      `CREATE TABLE IF NOT EXISTS timeslots (
        id VARCHAR(32) PRIMARY KEY,
        exam_date DATE NOT NULL,
        start_time TIME NOT NULL,
        end_time TIME NOT NULL,
        label VARCHAR(120) NOT NULL,
        ethiopian_label VARCHAR(160) NULL,
        day_index INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_timeslot_window (exam_date, start_time, end_time)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
      `CREATE TABLE IF NOT EXISTS students (
        id VARCHAR(32) PRIMARY KEY,
        student_number VARCHAR(32) NOT NULL UNIQUE,
        full_name VARCHAR(255) NOT NULL,
        major VARCHAR(120) NOT NULL,
        year_level INT NOT NULL DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
      `CREATE TABLE IF NOT EXISTS invigilators (
        id VARCHAR(32) PRIMARY KEY,
        staff_code VARCHAR(32) NOT NULL UNIQUE,
        full_name VARCHAR(255) NOT NULL,
        department VARCHAR(120) NOT NULL,
        max_shifts INT NOT NULL DEFAULT 4,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
      `CREATE TABLE IF NOT EXISTS enrollments (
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
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
      `CREATE TABLE IF NOT EXISTS exam_schedules (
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
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
      `CREATE TABLE IF NOT EXISTS exam_preferences (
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
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
      `CREATE TABLE IF NOT EXISTS app_settings (
        setting_key VARCHAR(64) PRIMARY KEY,
        setting_value LONGTEXT NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    ];

    for (const ddl of ddlStatements) {
      await pool.query(ddl);
    }

    await this.ensureColumnExists(pool, 'courses', 'campus', "VARCHAR(120) NOT NULL DEFAULT 'Main Campus'");
    await this.ensureColumnExists(pool, 'rooms', 'campus', "VARCHAR(120) NOT NULL DEFAULT 'Main Campus'");
    await this.ensureColumnExists(pool, 'timeslots', 'ethiopian_label', 'VARCHAR(160) NULL');

    this.schemaReady = true;
  }

  private async batchInsert(
    conn: mysql.PoolConnection,
    sqlPrefix: string,
    rows: unknown[][],
    chunkSize = 400,
  ): Promise<void> {
    if (rows.length === 0) return;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      await conn.query(`${sqlPrefix} VALUES ?`, [chunk]);
    }
  }

  private buildInitialDataset(): ExamFlowDataset {
    const seed = createRealisticSeedData();
    const result = solveScheduleCSP(
      seed.courses,
      seed.rooms,
      seed.timeslots,
      seed.enrollments,
      [],
      {
        approvedPreferences: seed.preferences,
        invigilators: seed.invigilators,
        students: seed.students,
        wellnessConfig: seed.wellnessConfig,
      },
    );
    return {
      courses: seed.courses,
      rooms: seed.rooms,
      timeslots: seed.timeslots,
      students: seed.students,
      enrollments: seed.enrollments,
      invigilators: seed.invigilators,
      schedule: result.schedule,
      preferences: seed.preferences,
      wellnessConfig: seed.wellnessConfig,
      lastSolverMetrics: result.metrics,
    };
  }

  private saveLocalFile(dataset: ExamFlowDataset): void {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const payload = {
      ...dataset,
      _coordinatorAuthHash: this.coordinatorAuthHash,
    };
    fs.writeFileSync(DATA_FILE, JSON.stringify(payload, null, 2), 'utf8');
  }

  private loadLocalFile(): ExamFlowDataset {
    if (fs.existsSync(DATA_FILE)) {
      try {
        const raw = fs.readFileSync(DATA_FILE, 'utf8');
        const parsed = JSON.parse(raw) as ExamFlowDataset & { _coordinatorAuthHash?: string | null };
        if (typeof parsed._coordinatorAuthHash === 'string' && parsed._coordinatorAuthHash.startsWith('scrypt$')) {
          this.coordinatorAuthHash = parsed._coordinatorAuthHash;
        }
        delete parsed._coordinatorAuthHash;
        // Require upgraded schema fields (invigilators, roomType, wellnessConfig) so older caches re-seed cleanly
        const hasUpgradedSchema =
          Array.isArray(parsed.courses) &&
          parsed.courses.length > 0 &&
          Array.isArray(parsed.invigilators) &&
          parsed.invigilators.length > 0 &&
          Boolean(parsed.rooms?.[0]?.roomType) &&
          Boolean(parsed.rooms?.[0]?.campus) &&
          Boolean(parsed.timeslots?.[0]?.ethiopianLabel) &&
          Boolean(parsed.wellnessConfig) &&
          parsed.lastSolverMetrics?.studentFatigueScore !== undefined;

        if (hasUpgradedSchema) {
          if (!Array.isArray(parsed.preferences)) {
            parsed.preferences = createRealisticSeedData().preferences;
            this.saveLocalFile(parsed);
          }
          return parsed;
        }
      } catch {
        // Fallback to fresh upgraded seed if corrupted or legacy format
      }
    }
    const fresh = this.buildInitialDataset();
    this.saveLocalFile(fresh);
    return fresh;
  }

  private async connectAndInitializeMysql(cfg: MysqlConnectionConfig): Promise<void> {
    let pool = await this.ensureMysqlPool();
    try {
      await this.ensureMysqlSchema(pool);
    } catch (err) {
      const mysqlErr = err as { code?: string; errno?: number };
      if (mysqlErr?.code === 'ER_BAD_DB_ERROR' || mysqlErr?.errno === 1049) {
        await this.pool?.end().catch(() => {});
        this.pool = null;
        await this.ensureDatabaseExistsIfMissing(cfg);
        pool = await this.ensureMysqlPool();
        await this.ensureMysqlSchema(pool);
      } else {
        throw err;
      }
    }

    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      `SELECT
        (SELECT COUNT(*) FROM courses) AS coursesCnt,
        (SELECT COUNT(*) FROM rooms) AS roomsCnt,
        (SELECT COUNT(*) FROM timeslots) AS slotsCnt,
        (SELECT COUNT(*) FROM students) AS studentsCnt`,
    );
    const counts = rows[0] ?? {};
    const needsSeed =
      Number(counts.coursesCnt ?? 0) === 0 ||
      Number(counts.roomsCnt ?? 0) === 0 ||
      Number(counts.slotsCnt ?? 0) === 0 ||
      Number(counts.studentsCnt ?? 0) === 0;

    if (needsSeed) {
      const fresh = this.buildInitialDataset();
      await this.syncDatasetToMysql(fresh, true);
      console.log(
        `Auto-created schema and seeded ${fresh.courses.length} courses, ${fresh.rooms.length} rooms, ${fresh.students.length} students into ${cfg.database}.`,
      );
    }

    this.cache = await this.loadFromMysql();
    this.mysqlActive = true;
    this.mysqlSslActive = cfg.sslRequired;
    this.mysqlProvider = cfg.provider;
    this.saveLocalFile(this.cache);
    this.initialized = true;
    const providerName = cfg.provider === 'tidb' ? 'TiDB Cloud Serverless' : 'MySQL';
    const tlsMode = cfg.sslRequired
      ? this.sslAllowSelfSigned || !cfg.rejectUnauthorized
        ? 'TLSv1.2+ (encrypted, unverified CA)'
        : 'TLSv1.2+ (verified CA)'
      : 'DISABLED';
    console.log(`Connected to ${providerName} (${cfg.host}:${cfg.port}/${cfg.database}, TLS=${tlsMode})`);
  }

  async init(): Promise<void> {
    if (this.initialized) return;

    const cfg = parseMysqlConfig();
    if (cfg) {
      try {
        await this.connectAndInitializeMysql(cfg);
        return;
      } catch (err) {
        if (cfg.sslRequired && !cfg.strictVerifyExplicit && !this.sslAllowSelfSigned && isSelfSignedTlsError(err)) {
          console.warn(
            'MySQL/TiDB certificate chain was not trusted by default system CAs; retrying over TLS 1.2+ with rejectUnauthorized=false (set MYSQL_SSL=VERIFY_IDENTITY to enforce strict CA verification).',
          );
          await this.pool?.end().catch(() => {});
          this.pool = null;
          this.schemaReady = false;
          this.sslAllowSelfSigned = true;
          try {
            await this.connectAndInitializeMysql(cfg);
            return;
          } catch (retryErr) {
            console.warn('MySQL/TiDB connection unavailable after TLS retry, falling back to local persisted store:', retryErr);
          }
        } else {
          console.warn('MySQL/TiDB connection unavailable, falling back to local persisted store:', err);
        }
        await this.pool?.end().catch(() => {});
        this.pool = null;
        this.schemaReady = false;
      }
    }

    this.mysqlActive = false;
    this.mysqlSslActive = false;
    this.mysqlProvider = 'local';
    this.cache = this.loadLocalFile();
    this.initialized = true;
  }

  private async loadFromMysql(): Promise<ExamFlowDataset> {
    const pool = await this.ensureMysqlPool();
    const [courseRows] = await pool.query<mysql.RowDataPacket[]>(
      'SELECT id, code, title, department, campus, instructor, enrolled_count AS enrolledCount, duration_minutes AS durationMinutes, required_room_type AS requiredRoomType, requires_ground_floor AS requiresGroundFloor FROM courses ORDER BY code',
    );
    const [roomRows] = await pool.query<mysql.RowDataPacket[]>(
      'SELECT id, name, building, campus, capacity, room_type AS roomType, is_ground_floor AS isGroundFloor, has_computers AS hasComputers FROM rooms ORDER BY capacity DESC',
    );
    const [slotRows] = await pool.query<mysql.RowDataPacket[]>(
      "SELECT id, DATE_FORMAT(exam_date, '%Y-%m-%d') AS date, TIME_FORMAT(start_time, '%H:%i') AS startTime, TIME_FORMAT(end_time, '%H:%i') AS endTime, label, ethiopian_label AS ethiopianLabel, day_index AS dayIndex FROM timeslots ORDER BY exam_date, start_time",
    );
    const [studentRows] = await pool.query<mysql.RowDataPacket[]>(
      'SELECT id, student_number AS studentNumber, full_name AS fullName, major, year_level AS yearLevel FROM students ORDER BY student_number',
    );
    const [invRows] = await pool.query<mysql.RowDataPacket[]>(
      'SELECT id, staff_code AS staffCode, full_name AS fullName, department, max_shifts AS maxShifts FROM invigilators ORDER BY staff_code',
    );
    const [enrollRows] = await pool.query<mysql.RowDataPacket[]>(
      'SELECT student_id AS studentId, course_id AS courseId FROM enrollments',
    );
    const [schedRows] = await pool.query<mysql.RowDataPacket[]>(
      'SELECT course_id AS courseId, timeslot_id AS timeslotId, room_id AS roomId, invigilator_id AS invigilatorId, assigned_seats AS assignedSeats, student_range_start AS studentRangeStart, student_range_end AS studentRangeEnd, is_pinned AS isPinned, assigned_by AS assignedBy FROM exam_schedules ORDER BY course_id, student_range_start',
    );
    const [prefRows] = await pool.query<mysql.RowDataPacket[]>(
      'SELECT id, requester_name AS requesterName, requester_role AS requesterRole, requester_code AS requesterCode, course_id AS courseId, preferred_timeslot_id AS preferredTimeslotId, preferred_room_id AS preferredRoomId, reason, status, resolution_note AS resolutionNote, created_at AS createdAt FROM exam_preferences ORDER BY id DESC',
    );
    const [settingRows] = await pool.query<mysql.RowDataPacket[]>(
      'SELECT setting_key AS settingKey, setting_value AS settingValue FROM app_settings',
    );

    const courses: Course[] = courseRows.map((r) => ({
      id: String(r.id),
      code: String(r.code),
      title: String(r.title),
      department: String(r.department),
      campus: String(r.campus || 'Main Campus'),
      instructor: String(r.instructor),
      enrolledCount: Number(r.enrolledCount),
      durationMinutes: Number(r.durationMinutes),
      requiredRoomType: (r.requiredRoomType as RequiredRoomType) || 'ANY',
      requiresGroundFloor: Boolean(r.requiresGroundFloor),
    }));

    const rooms: Room[] = roomRows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      building: String(r.building),
      campus: String(r.campus || 'Main Campus'),
      capacity: Number(r.capacity),
      roomType: (r.roomType as RoomType) || 'LECTURE_HALL',
      isGroundFloor: Boolean(r.isGroundFloor),
      hasComputers: Boolean(r.hasComputers) || r.roomType === 'COMPUTER_LAB',
    }));

    const timeslots: TimeSlot[] = slotRows.map((r) => ({
      id: String(r.id),
      date: String(r.date),
      startTime: String(r.startTime),
      endTime: String(r.endTime),
      label: String(r.label),
      ethiopianLabel: r.ethiopianLabel ? String(r.ethiopianLabel) : undefined,
      dayIndex: Number(r.dayIndex),
    }));

    const students: Student[] = studentRows.map((r) => ({
      id: String(r.id),
      studentNumber: String(r.studentNumber),
      fullName: String(r.fullName),
      major: String(r.major),
      yearLevel: Number(r.yearLevel),
    }));

    const invigilators: Invigilator[] = invRows.map((r) => ({
      id: String(r.id),
      staffCode: String(r.staffCode),
      fullName: String(r.fullName),
      department: String(r.department),
      maxShifts: Number(r.maxShifts),
    }));

    const enrollments: Enrollment[] = enrollRows.map((r) => ({
      studentId: String(r.studentId),
      courseId: String(r.courseId),
    }));

    const byCourse = new Map<string, { base: mysql.RowDataPacket; allocs: RoomAllocation[] }>();
    for (const r of schedRows) {
      const cid = String(r.courseId);
      let entry = byCourse.get(cid);
      if (!entry) {
        entry = { base: r, allocs: [] };
        byCourse.set(cid, entry);
      }
      entry.allocs.push({
        roomId: String(r.roomId),
        assignedSeats: Number(r.assignedSeats || 0),
        studentRangeStart: Number(r.studentRangeStart || 1),
        studentRangeEnd: Number(r.studentRangeEnd || 1),
        invigilatorId: r.invigilatorId ? String(r.invigilatorId) : undefined,
      });
    }

    const rawSchedule: ScheduledExam[] = Array.from(byCourse.values()).map(({ base, allocs }) => ({
      courseId: String(base.courseId),
      timeslotId: String(base.timeslotId),
      roomId: allocs[0].roomId,
      allocations: allocs,
      invigilatorId: allocs[0].invigilatorId,
      isPinned: Boolean(base.isPinned),
      assignedBy:
        base.assignedBy === 'manual'
          ? 'manual'
          : base.assignedBy === 'repair'
            ? 'repair'
            : 'csp_solver',
    }));

    const schedule = hydrateAllocationStudentRanges(
      rawSchedule,
      courses,
      rooms,
      students,
      enrollments,
      invigilators,
    );

    const preferences: ExamPreference[] = prefRows.map((r) => ({
      id: Number(r.id),
      requesterName: String(r.requesterName),
      requesterRole: r.requesterRole === 'INSTRUCTOR' ? 'INSTRUCTOR' : 'STUDENT',
      requesterCode: String(r.requesterCode),
      courseId: String(r.courseId),
      preferredTimeslotId: String(r.preferredTimeslotId),
      preferredRoomId: r.preferredRoomId ? String(r.preferredRoomId) : null,
      reason: String(r.reason),
      status: String(r.status) as PreferenceStatus,
      resolutionNote: r.resolutionNote ? String(r.resolutionNote) : null,
      createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
    }));

    const settingsMap = new Map<string, string>();
    for (const row of settingRows) {
      settingsMap.set(String(row.settingKey), String(row.settingValue));
    }
    const savedAuthHash = settingsMap.get('coordinatorAuthHash');
    if (savedAuthHash && savedAuthHash.startsWith('scrypt$')) {
      this.coordinatorAuthHash = savedAuthHash;
    }

    let wellnessConfig: WellnessConfig = { ...DEFAULT_WELLNESS_CONFIG };
    const savedWellness = settingsMap.get('wellnessConfig');
    if (savedWellness) {
      try {
        const parsed = JSON.parse(savedWellness) as Partial<WellnessConfig>;
        wellnessConfig = {
          avoidBackToBack: parsed.avoidBackToBack ?? DEFAULT_WELLNESS_CONFIG.avoidBackToBack,
          maxExamsPerDay: Number(parsed.maxExamsPerDay || DEFAULT_WELLNESS_CONFIG.maxExamsPerDay),
        };
      } catch {
        // Keep default
      }
    }

    let lastSolverMetrics: SolverMetrics | null = null;
    const savedMetrics = settingsMap.get('lastSolverMetrics');
    if (savedMetrics) {
      try {
        lastSolverMetrics = JSON.parse(savedMetrics) as SolverMetrics;
      } catch {
        lastSolverMetrics = null;
      }
    }

    if (!lastSolverMetrics && schedule.length > 0) {
      const check = validateSchedule(
        schedule,
        courses,
        rooms,
        timeslots,
        enrollments,
        invigilators,
        wellnessConfig,
      );
      const approvedPrefs = preferences.filter(
        (p) => p.status === 'APPROVED' || p.status === 'CONFLICT_OVERRIDDEN',
      );
      const honoredCount = approvedPrefs.filter((p) => {
        const item = schedule.find((s) => s.courseId === p.courseId);
        if (!item || item.timeslotId !== p.preferredTimeslotId) return false;
        if (p.preferredRoomId) {
          return getExamAllocations(item).some((a) => a.roomId === p.preferredRoomId);
        }
        return true;
      }).length;
      const assignedInvIds = new Set<string>();
      for (const s of schedule) {
        for (const a of getExamAllocations(s)) {
          if (a.invigilatorId) assignedInvIds.add(a.invigilatorId);
        }
      }
      lastSolverMetrics = {
        solveTimeMs: 0,
        backtracks: 0,
        nodesVisited: schedule.length,
        prunedCount: 0,
        roomUtilizationPct: check.roomUtilizationPct,
        totalSeatCapacityUsed: check.totalSeatCapacityUsed,
        totalEnrolledSeats: check.totalEnrolledSeats,
        conflictCount: check.violations.length,
        scheduledCount: schedule.length,
        totalCourses: courses.length,
        solved: check.violations.length === 0 && schedule.length === courses.length,
        preferencesHonoredPct:
          approvedPrefs.length === 0 ? 100 : Math.round((honoredCount / approvedPrefs.length) * 100),
        preferencesHonoredCount: honoredCount,
        approvedPreferencesCount: approvedPrefs.length,
        backToBackStudentCount: check.backToBackStudentCount,
        overDailyLimitStudentCount: check.overDailyLimitStudentCount,
        studentFatigueScore: check.studentFatigueScore,
        splitCoursesCount: schedule.filter((s) => getExamAllocations(s).length > 1).length,
        assignedInvigilatorsCount: assignedInvIds.size,
      };
    }

    return {
      courses,
      rooms,
      timeslots,
      students,
      enrollments,
      invigilators,
      schedule,
      preferences,
      wellnessConfig,
      lastSolverMetrics,
    };
  }

  private async syncDatasetToMysql(dataset: ExamFlowDataset, throwOnError = false): Promise<void> {
    if (!this.isMysqlConfigured()) return;

    const executeSync = async (): Promise<void> => {
      const pool = await this.ensureMysqlPool();
      await this.ensureMysqlSchema(pool);
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.query('DELETE FROM exam_preferences');
        await conn.query('DELETE FROM exam_schedules');
        await conn.query('DELETE FROM enrollments');
        await conn.query('DELETE FROM invigilators');
        await conn.query('DELETE FROM students');
        await conn.query('DELETE FROM timeslots');
        await conn.query('DELETE FROM rooms');
        await conn.query('DELETE FROM courses');

        await this.batchInsert(
          conn,
          'INSERT INTO courses (id, code, title, department, campus, instructor, enrolled_count, duration_minutes, required_room_type, requires_ground_floor)',
          dataset.courses.map((c) => [
            c.id,
            c.code,
            c.title,
            c.department,
            c.campus || 'Main Campus',
            c.instructor,
            c.enrolledCount,
            c.durationMinutes,
            c.requiredRoomType,
            c.requiresGroundFloor ? 1 : 0,
          ]),
        );

        await this.batchInsert(
          conn,
          'INSERT INTO rooms (id, name, building, campus, capacity, room_type, is_ground_floor, has_computers)',
          dataset.rooms.map((r) => [
            r.id,
            r.name,
            r.building,
            r.campus || 'Main Campus',
            r.capacity,
            r.roomType,
            r.isGroundFloor ? 1 : 0,
            r.roomType === 'COMPUTER_LAB' || r.hasComputers ? 1 : 0,
          ]),
        );

        await this.batchInsert(
          conn,
          'INSERT INTO timeslots (id, exam_date, start_time, end_time, label, ethiopian_label, day_index)',
          dataset.timeslots.map((t) => [
            t.id,
            t.date,
            t.startTime,
            t.endTime,
            t.label,
            t.ethiopianLabel ?? null,
            t.dayIndex,
          ]),
        );

        await this.batchInsert(
          conn,
          'INSERT INTO students (id, student_number, full_name, major, year_level)',
          dataset.students.map((s) => [s.id, s.studentNumber, s.fullName, s.major, s.yearLevel]),
        );

        await this.batchInsert(
          conn,
          'INSERT INTO invigilators (id, staff_code, full_name, department, max_shifts)',
          dataset.invigilators.map((inv) => [
            inv.id,
            inv.staffCode,
            inv.fullName,
            inv.department,
            inv.maxShifts,
          ]),
        );

        await this.batchInsert(
          conn,
          'INSERT INTO enrollments (student_id, course_id)',
          dataset.enrollments.map((e) => [e.studentId, e.courseId]),
        );

        const scheduleRows: unknown[][] = [];
        for (const sc of dataset.schedule) {
          for (const alloc of getExamAllocations(sc)) {
            scheduleRows.push([
              sc.courseId,
              sc.timeslotId,
              alloc.roomId,
              alloc.invigilatorId ?? sc.invigilatorId ?? null,
              alloc.assignedSeats,
              alloc.studentRangeStart,
              alloc.studentRangeEnd,
              sc.isPinned ? 1 : 0,
              sc.assignedBy,
            ]);
          }
        }
        await this.batchInsert(
          conn,
          'INSERT INTO exam_schedules (course_id, timeslot_id, room_id, invigilator_id, assigned_seats, student_range_start, student_range_end, is_pinned, assigned_by)',
          scheduleRows,
        );

        await this.batchInsert(
          conn,
          'INSERT INTO exam_preferences (id, requester_name, requester_role, requester_code, course_id, preferred_timeslot_id, preferred_room_id, reason, status, resolution_note)',
          dataset.preferences.map((pr) => [
            pr.id,
            pr.requesterName,
            pr.requesterRole,
            pr.requesterCode,
            pr.courseId,
            pr.preferredTimeslotId,
            pr.preferredRoomId,
            pr.reason,
            pr.status,
            pr.resolutionNote ?? null,
          ]),
        );

        const settingsRows = [
          ['wellnessConfig', JSON.stringify(dataset.wellnessConfig)],
          ['lastSolverMetrics', JSON.stringify(dataset.lastSolverMetrics)],
          ...(this.coordinatorAuthHash ? [['coordinatorAuthHash', this.coordinatorAuthHash]] : []),
        ];
        await conn.query(
          'INSERT INTO app_settings (setting_key, setting_value) VALUES ? ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)',
          [settingsRows],
        );

        await conn.commit();
      } catch (err) {
        await conn.rollback().catch(() => {});
        throw err;
      } finally {
        conn.release();
      }
    };

    try {
      await executeSync();
    } catch (err) {
      if (isTransientConnectionError(err)) {
        try {
          await this.resetMysqlPool();
          await executeSync();
          return;
        } catch (retryErr) {
          console.warn('MySQL sync retry failed:', retryErr);
          if (throwOnError) throw retryErr;
          return;
        }
      }
      console.warn('MySQL sync failed:', err);
      if (throwOnError) {
        throw err;
      }
    }
  }

  private async persist(): Promise<void> {
    if (!this.cache) return;
    this.recomputeCourseCounts();
    this.saveLocalFile(this.cache);
    if (this.isMysqlConfigured()) {
      await this.syncDatasetToMysql(this.cache, false);
    }
  }

  private recomputeCourseCounts(): void {
    if (!this.cache) return;
    const counts = new Map<string, number>();
    for (const e of this.cache.enrollments) {
      counts.set(e.courseId, (counts.get(e.courseId) ?? 0) + 1);
    }
    for (const c of this.cache.courses) {
      const actual = counts.get(c.id);
      if (actual !== undefined && actual > 0) {
        c.enrolledCount = actual;
      } else {
        const current = Number(c.enrolledCount);
        c.enrolledCount = Number.isFinite(current) ? Math.max(1, Math.min(5000, Math.round(current))) : 30;
      }
    }
  }

  async getDataset(): Promise<ExamFlowDataset> {
    await this.init();
    return this.cache!;
  }

  async getCoordinatorAuthHash(): Promise<string | null> {
    await this.init();
    return this.coordinatorAuthHash;
  }

  async claimCoordinatorAuthHash(hash: string): Promise<boolean> {
    await this.init();
    if (this.coordinatorAuthHash) {
      return false;
    }
    this.coordinatorAuthHash = hash;
    if (this.cache) {
      this.saveLocalFile(this.cache);
    }
    if (this.isMysqlConfigured()) {
      try {
        const pool = await this.ensureMysqlPool();
        await pool.query(
          'INSERT IGNORE INTO app_settings (setting_key, setting_value) VALUES (?, ?)',
          ['coordinatorAuthHash', hash],
        );
        const [rows] = await pool.query<mysql.RowDataPacket[]>(
          'SELECT setting_value AS val FROM app_settings WHERE setting_key = ?',
          ['coordinatorAuthHash'],
        );
        const stored = rows[0]?.val ? String(rows[0].val) : null;
        if (stored && stored !== hash) {
          this.coordinatorAuthHash = stored;
          return false;
        }
      } catch (err) {
        console.warn('MySQL claimCoordinatorAuthHash sync skipped:', err);
      }
    }
    return true;
  }

  async resetToSeed(): Promise<ExamFlowDataset> {
    await this.init();
    this.cache = this.buildInitialDataset();
    this.recomputeCourseCounts();
    this.saveLocalFile(this.cache);
    if (this.isMysqlConfigured()) {
      await this.syncDatasetToMysql(this.cache, true);
    }
    return this.cache;
  }

  async setWellnessConfig(config: WellnessConfig): Promise<WellnessConfig> {
    await this.init();
    this.cache!.wellnessConfig = {
      avoidBackToBack: Boolean(config.avoidBackToBack),
      maxExamsPerDay: Math.max(1, Math.min(3, Number(config.maxExamsPerDay || 2))),
    };
    await this.persist();
    return this.cache!.wellnessConfig;
  }

  async upsertCourse(course: Course): Promise<Course> {
    await this.init();
    const idx = this.cache!.courses.findIndex((c) => c.id === course.id);
    if (idx >= 0) {
      this.cache!.courses[idx] = course;
    } else {
      this.cache!.courses.push(course);
    }
    await this.persist();
    return course;
  }

  async deleteCourse(courseId: string): Promise<void> {
    await this.init();
    this.cache!.courses = this.cache!.courses.filter((c) => c.id !== courseId);
    this.cache!.enrollments = this.cache!.enrollments.filter((e) => e.courseId !== courseId);
    this.cache!.schedule = this.cache!.schedule.filter((s) => s.courseId !== courseId);
    this.cache!.preferences = this.cache!.preferences.filter((p) => p.courseId !== courseId);
    await this.persist();
  }

  async upsertRoom(room: Room): Promise<Room> {
    await this.init();
    const idx = this.cache!.rooms.findIndex((r) => r.id === room.id);
    if (idx >= 0) {
      this.cache!.rooms[idx] = room;
    } else {
      this.cache!.rooms.push(room);
    }
    await this.persist();
    return room;
  }

  async deleteRoom(roomId: string): Promise<void> {
    await this.init();
    this.cache!.rooms = this.cache!.rooms.filter((r) => r.id !== roomId);
    this.cache!.schedule = this.cache!.schedule.filter(
      (s) => !getExamAllocations(s).some((a) => a.roomId === roomId),
    );
    this.cache!.preferences = this.cache!.preferences.map((p) =>
      p.preferredRoomId === roomId ? { ...p, preferredRoomId: null } : p,
    );
    await this.persist();
  }

  async upsertInvigilator(inv: Invigilator): Promise<Invigilator> {
    await this.init();
    const idx = this.cache!.invigilators.findIndex((i) => i.id === inv.id);
    if (idx >= 0) {
      this.cache!.invigilators[idx] = inv;
    } else {
      this.cache!.invigilators.push(inv);
    }
    await this.persist();
    return inv;
  }

  async deleteInvigilator(invId: string): Promise<void> {
    await this.init();
    this.cache!.invigilators = this.cache!.invigilators.filter((i) => i.id !== invId);
    this.cache!.schedule = this.cache!.schedule.map((s) => ({
      ...s,
      invigilatorId: s.invigilatorId === invId ? undefined : s.invigilatorId,
      allocations: s.allocations?.map((a) =>
        a.invigilatorId === invId ? { ...a, invigilatorId: undefined, invigilatorName: undefined } : a,
      ),
    }));
    await this.persist();
  }

  async upsertTimeslot(slot: TimeSlot): Promise<TimeSlot> {
    await this.init();
    const idx = this.cache!.timeslots.findIndex((t) => t.id === slot.id);
    if (idx >= 0) {
      this.cache!.timeslots[idx] = slot;
    } else {
      this.cache!.timeslots.push(slot);
      this.cache!.timeslots.sort((a, b) =>
        `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`),
      );
    }
    await this.persist();
    return slot;
  }

  async deleteTimeslot(slotId: string): Promise<void> {
    await this.init();
    this.cache!.timeslots = this.cache!.timeslots.filter((t) => t.id !== slotId);
    this.cache!.schedule = this.cache!.schedule.filter((s) => s.timeslotId !== slotId);
    this.cache!.preferences = this.cache!.preferences.filter(
      (p) => p.preferredTimeslotId !== slotId,
    );
    await this.persist();
  }

  async addEnrollment(studentNumber: string, studentName: string, courseId: string, major = 'General'): Promise<void> {
    await this.init();
    let student = this.cache!.students.find(
      (s) => s.studentNumber.toUpperCase() === studentNumber.toUpperCase() || s.id === studentNumber,
    );
    if (!student) {
      student = {
        id: `STU-${Date.now().toString(36).toUpperCase()}`,
        studentNumber: studentNumber.toUpperCase(),
        fullName: studentName || studentNumber,
        major,
        yearLevel: 1,
      };
      this.cache!.students.push(student);
    }
    const exists = this.cache!.enrollments.some(
      (e) => e.studentId === student!.id && e.courseId === courseId,
    );
    if (!exists) {
      this.cache!.enrollments.push({ studentId: student.id, courseId });
    }
    await this.persist();
  }

  async removeEnrollment(studentId: string, courseId: string): Promise<void> {
    await this.init();
    this.cache!.enrollments = this.cache!.enrollments.filter(
      (e) => !(e.studentId === studentId && e.courseId === courseId),
    );
    await this.persist();
  }

  async setSchedule(schedule: ScheduledExam[], metrics: SolverMetrics | null): Promise<void> {
    await this.init();
    this.cache!.schedule = schedule;
    this.cache!.lastSolverMetrics = metrics;
    await this.persist();
  }

  enrichPreference(pref: ExamPreference): ExamPreferenceView {
    const data = this.cache!;
    const course = data.courses.find((c) => c.id === pref.courseId);
    const slot = data.timeslots.find((t) => t.id === pref.preferredTimeslotId);
    const room = pref.preferredRoomId
      ? data.rooms.find((r) => r.id === pref.preferredRoomId)
      : null;

    const check = checkPreferenceCompatibility(
      pref,
      data.courses,
      data.rooms,
      data.timeslots,
      data.enrollments,
      data.schedule,
    );

    return {
      ...pref,
      courseCode: course?.code ?? pref.courseId,
      courseTitle: course?.title ?? 'Unknown Course',
      timeslotLabel: slot?.label ?? pref.preferredTimeslotId,
      roomName: room?.name ?? null,
      compatible: check.compatible,
      compatibilityHints: check.hints,
    };
  }

  async getEnrichedPreferences(): Promise<ExamPreferenceView[]> {
    await this.init();
    return [...this.cache!.preferences]
      .sort((a, b) => b.id - a.id)
      .map((p) => this.enrichPreference(p));
  }

  async addPreference(input: {
    requesterName: string;
    requesterRole: PreferenceRole;
    requesterCode: string;
    courseId: string;
    preferredTimeslotId: string;
    preferredRoomId: string | null;
    reason: string;
  }): Promise<ExamPreferenceView> {
    await this.init();
    const maxId = this.cache!.preferences.reduce((m, p) => Math.max(m, p.id), 0);
    const nextPref: ExamPreference = {
      id: maxId + 1,
      requesterName: input.requesterName,
      requesterRole: input.requesterRole,
      requesterCode: input.requesterCode,
      courseId: input.courseId,
      preferredTimeslotId: input.preferredTimeslotId,
      preferredRoomId: input.preferredRoomId || null,
      reason: input.reason,
      status: 'PENDING',
      resolutionNote: null,
      createdAt: new Date().toISOString(),
    };
    this.cache!.preferences.push(nextPref);
    await this.persist();
    return this.enrichPreference(nextPref);
  }

  async updatePreferenceStatus(
    id: number,
    status: PreferenceStatus,
    resolutionNote?: string | null,
  ): Promise<ExamPreferenceView | null> {
    await this.init();
    const pref = this.cache!.preferences.find((p) => p.id === id);
    if (!pref) return null;
    pref.status = status;
    if (resolutionNote !== undefined) {
      pref.resolutionNote = resolutionNote;
    } else if (status === 'APPROVED') {
      pref.resolutionNote = null;
    }
    await this.persist();
    return this.enrichPreference(pref);
  }

  async applyOverriddenPreferences(
    overrides: Array<{ id: number; resolutionNote: string }>,
  ): Promise<void> {
    await this.init();
    const overrideMap = new Map(overrides.map((o) => [o.id, o.resolutionNote]));
    for (const p of this.cache!.preferences) {
      if (overrideMap.has(p.id)) {
        p.status = 'CONFLICT_OVERRIDDEN';
        p.resolutionNote = overrideMap.get(p.id) ?? null;
      } else if (p.status === 'CONFLICT_OVERRIDDEN') {
        p.status = 'APPROVED';
        p.resolutionNote = null;
      }
    }
    await this.persist();
  }

  async bulkImport(type: 'courses' | 'rooms' | 'timeslots' | 'enrollments', rows: Record<string, string>[]): Promise<number> {
    await this.init();
    let imported = 0;

    const clampFiniteInt = (val: unknown, min: number, max: number, fallback: number): number => {
      const n = Number(val);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
    };

    if (type === 'courses') {
      for (const r of rows) {
        const code = (r.code || '').trim().toUpperCase();
        const title = (r.title || '').trim();
        if (!code || !title) continue;
        const existing = this.cache!.courses.find((c) => c.code.toLowerCase() === code.toLowerCase());
        const id = existing?.id || `CRS-${Date.now().toString(36)}-${imported}`;
        const rawReqType = String(r.required_room_type || r.requiredRoomType || 'ANY').toUpperCase();
        const requiredRoomType: RequiredRoomType =
          rawReqType === 'COMPUTER_LAB' || rawReqType === 'DRAWING_STUDIO' || rawReqType === 'LECTURE_HALL'
            ? rawReqType
            : 'ANY';
        const course: Course = {
          id,
          code,
          title,
          department: (r.department || 'General').trim(),
          campus: (r.campus || 'Main Campus').trim(),
          instructor: (r.instructor || 'Faculty Staff').trim(),
          enrolledCount: clampFiniteInt(r.enrolled_count || r.enrolledCount, 1, 5000, 30),
          durationMinutes: clampFiniteInt(r.duration_minutes || r.durationMinutes, 30, 480, 150),
          requiredRoomType,
          requiresGroundFloor:
            String(r.requires_ground_floor || r.requiresGroundFloor || '').toLowerCase() === 'true' ||
            r.requires_ground_floor === '1',
        };
        if (existing) {
          Object.assign(existing, course);
        } else {
          this.cache!.courses.push(course);
        }
        imported++;
      }
    } else if (type === 'rooms') {
      for (const r of rows) {
        const name = (r.name || '').trim();
        const rawCap = Number(r.capacity);
        if (!name || !Number.isFinite(rawCap) || rawCap < 1 || rawCap > 2500) continue;
        const capacity = Math.round(rawCap);
        const existing = this.cache!.rooms.find((rm) => rm.name.toLowerCase() === name.toLowerCase());
        const id = existing?.id || `RM-${Date.now().toString(36)}-${imported}`;
        const hasComputers =
          String(r.has_computers || r.hasComputers || '').toLowerCase() === 'true' ||
          r.has_computers === '1';
        const rawRoomType = String(r.room_type || r.roomType || '').toUpperCase();
        const roomType: RoomType =
          rawRoomType === 'COMPUTER_LAB' || rawRoomType === 'DRAWING_STUDIO'
            ? rawRoomType
            : hasComputers
              ? 'COMPUTER_LAB'
              : 'LECTURE_HALL';
        const room: Room = {
          id,
          name,
          building: (r.building || 'Central Hall').trim(),
          campus: (r.campus || 'Main Campus').trim(),
          capacity,
          roomType,
          isGroundFloor:
            String(r.is_ground_floor || r.isGroundFloor || '').toLowerCase() === 'true' ||
            r.is_ground_floor === '1',
          hasComputers: roomType === 'COMPUTER_LAB',
        };
        if (existing) {
          Object.assign(existing, room);
        } else {
          this.cache!.rooms.push(room);
        }
        imported++;
      }
    } else if (type === 'timeslots') {
      for (const r of rows) {
        const date = (r.date || r.exam_date || '').trim();
        const startTime = (r.start_time || r.startTime || '').trim();
        const endTime = (r.end_time || r.endTime || '').trim();
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
          Number.isNaN(Date.parse(`${date}T00:00:00Z`)) ||
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime) ||
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime)
        ) {
          continue;
        }
        const id = `TS-${Date.now().toString(36)}-${imported}`;
        const rawEth = (r.ethiopian_label || r.ethiopianLabel || '').trim();
        this.cache!.timeslots.push({
          id,
          date,
          startTime,
          endTime,
          label: (r.label || `${date} · ${startTime}–${endTime}`).trim(),
          ethiopianLabel: rawEth || undefined,
          dayIndex: clampFiniteInt(r.day_index || r.dayIndex, 0, 60, 0),
        });
        imported++;
      }
    } else if (type === 'enrollments') {
      const courseByCode = new Map(this.cache!.courses.map((c) => [c.code.toLowerCase(), c]));
      const studentByNum = new Map(this.cache!.students.map((s) => [s.studentNumber.toLowerCase(), s]));

      for (const r of rows) {
        const studentNumber = (r.student_number || r.studentNumber || r.student_id || '').trim();
        const courseCode = (r.course_code || r.courseCode || r.course_id || '').trim();
        if (!studentNumber || !courseCode) continue;

        const course =
          courseByCode.get(courseCode.toLowerCase()) ||
          this.cache!.courses.find((c) => c.id.toLowerCase() === courseCode.toLowerCase());
        if (!course) continue;

        let student = studentByNum.get(studentNumber.toLowerCase());
        if (!student) {
          student = {
            id: `STU-${Date.now().toString(36)}-${imported}`,
            studentNumber: studentNumber.toUpperCase(),
            fullName: (r.full_name || r.student_name || studentNumber).trim(),
            major: (r.major || course.department).trim(),
            yearLevel: clampFiniteInt(r.year_level, 1, 10, 1),
          };
          this.cache!.students.push(student);
          studentByNum.set(student.studentNumber.toLowerCase(), student);
        }

        const exists = this.cache!.enrollments.some(
          (e) => e.studentId === student!.id && e.courseId === course.id,
        );
        if (!exists) {
          this.cache!.enrollments.push({ studentId: student.id, courseId: course.id });
          imported++;
        }
      }
    }

    await this.persist();
    return imported;
  }
}

export const store = new ExamFlowStore();
