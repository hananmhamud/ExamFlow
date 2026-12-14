import dotenv from 'dotenv';
dotenv.config();

import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { store } from './server/db/store.ts';
import {
  createRateLimiter,
  extractBearerToken,
  getEnvCoordinatorPasscode,
  getSecurityAuditLog,
  hashPasscodeScrypt,
  issueSessionToken,
  recordSecurityEvent,
  requireCoordinator,
  revokeSessionToken,
  verifyConstantTimeString,
  verifyPasscodeScrypt,
  verifySessionToken,
} from './server/security/auth.ts';
import {
  cleanId,
  cleanText,
  validateCourseInput,
  validateInvigilatorInput,
  validatePreferenceInput,
  validatePreferenceStatus,
  validateRoomInput,
  validateScheduleArray,
  validateTimeslotInput,
  validateWellnessInput,
} from './server/security/validation.ts';
import {
  buildConflictStructures,
  computeInvigilatorWorkloads,
  evaluateStudentWellness,
  generateBenchmarkReport,
  getExamAllocations,
  hydrateAllocationStudentRanges,
  repairScheduleOutage,
  solveScheduleCSP,
  validateSchedule,
} from './server/solver/cspEngine.ts';
import type { WellnessConfig } from './src/types/examflow.ts';

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT || 3000);

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Security headers compatible with iframe preview & WebGL
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    next();
  });

  app.use(['/api/auth', '/api/security'], (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  // Same-origin guard on state-changing API requests when an Origin header is present
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const origin = req.headers.origin;
      if (origin) {
        const expectedHost = (
          (typeof req.headers['x-forwarded-host'] === 'string'
            ? req.headers['x-forwarded-host'].split(',')[0]?.trim()
            : undefined) || req.headers.host
        )?.toLowerCase();
        try {
          const originHost = new URL(origin).host.toLowerCase();
          if (expectedHost && originHost !== expectedHost) {
            recordSecurityEvent(
              'ORIGIN_REJECTED',
              originHost,
              `Blocked cross-origin ${req.method} ${req.path}`,
            );
            res.status(403).json({ error: 'Cross-origin mutation blocked.' });
            return;
          }
        } catch {
          res.status(403).json({ error: 'Invalid Origin header.' });
          return;
        }
      }
    }
    next();
  });

  // Initialize database / seeded store on boot
  await store.init();
  const dbStatus = store.getDatabaseStatus();
  const dbLabel =
    dbStatus.provider === 'tidb'
      ? 'TiDB Cloud Serverless'
      : dbStatus.engine === 'mysql'
        ? 'MySQL'
        : 'Local Store';
  recordSecurityEvent(
    'SYSTEM_BOOT',
    'server',
    `ExamFlow started (${dbLabel}, TLS=${dbStatus.tlsEncrypted ? 'ON' : 'OFF'})`,
  );

  const authRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 15,
    label: 'coordinator authentication',
  });

  const heavyMutationLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 45,
    label: 'scheduling operations',
  });

  const publicSubmitLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    maxRequests: 25,
    label: 'preference submissions',
  });

  // --- Security & Coordinator Auth Routes ---

  app.get('/api/auth/status', async (req, res) => {
    try {
      const envPasscode = getEnvCoordinatorPasscode();
      const storedHash = await store.getCoordinatorAuthHash();
      const token = extractBearerToken(req);
      const claims = token ? verifySessionToken(token) : null;
      const bootstrapRequired = !envPasscode && !storedHash;

      res.json({
        authConfigured: !bootstrapRequired,
        bootstrapRequired,
        authenticated: Boolean(claims),
        role: claims ? 'coordinator' : 'viewer',
        expiresAt: claims ? new Date(claims.exp).toISOString() : null,
      });
    } catch (err) {
      console.error('GET /api/auth/status failed:', err);
      res.status(500).json({ error: 'Failed to check authentication status.' });
    }
  });

  app.post('/api/auth/setup', authRateLimiter, async (req, res) => {
    try {
      const envPasscode = getEnvCoordinatorPasscode();
      if (envPasscode) {
        res.status(409).json({
          error: 'Coordinator passcode is already managed via server environment configuration.',
        });
        return;
      }
      const existing = await store.getCoordinatorAuthHash();
      if (existing) {
        res.status(409).json({
          error: 'Coordinator access is already claimed. Sign in with your coordinator passcode.',
        });
        return;
      }

      const body = (req.body ?? {}) as { passcode?: unknown };
      const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
      if (passcode.length < 8 || passcode.length > 128) {
        res.status(400).json({
          error: 'Coordinator passcode must be between 8 and 128 characters.',
        });
        return;
      }

      const hashed = hashPasscodeScrypt(passcode);
      const claimed = await store.claimCoordinatorAuthHash(hashed);
      if (!claimed) {
        res.status(409).json({
          error: 'Coordinator access was already claimed. Please sign in instead.',
        });
        return;
      }

      const session = issueSessionToken('coordinator');
      recordSecurityEvent(
        'COORDINATOR_CLAIMED',
        'coordinator',
        'First-run coordinator passcode claimed & salted scrypt credential persisted',
      );
      res.status(201).json({
        authenticated: true,
        role: 'coordinator',
        token: session.token,
        expiresAt: session.expiresAt,
      });
    } catch (err) {
      console.error('POST /api/auth/setup failed:', err);
      res.status(500).json({ error: 'Failed to complete coordinator setup.' });
    }
  });

  app.post('/api/auth/login', authRateLimiter, async (req, res) => {
    try {
      const body = (req.body ?? {}) as { passcode?: unknown };
      const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
      if (!passcode) {
        res.status(400).json({ error: 'Passcode is required.' });
        return;
      }

      const envPasscode = getEnvCoordinatorPasscode();
      const storedHash = await store.getCoordinatorAuthHash();
      if (!envPasscode && !storedHash) {
        res.status(409).json({
          error: 'No coordinator passcode configured yet. Complete first-run setup first.',
          bootstrapRequired: true,
        });
        return;
      }

      let valid = false;
      if (envPasscode) {
        valid = verifyConstantTimeString(passcode, envPasscode);
      } else if (storedHash) {
        valid = verifyPasscodeScrypt(passcode, storedHash);
      }

      if (!valid) {
        recordSecurityEvent(
          'AUTH_FAILED',
          'visitor',
          'Rejected invalid coordinator sign-in attempt',
        );
        res.status(401).json({ error: 'Invalid coordinator passcode.' });
        return;
      }

      const session = issueSessionToken('coordinator');
      recordSecurityEvent(
        'COORDINATOR_LOGIN',
        'coordinator',
        'Coordinator unlocked administrative workspace via verified Bearer session',
      );
      res.json({
        authenticated: true,
        role: 'coordinator',
        token: session.token,
        expiresAt: session.expiresAt,
      });
    } catch (err) {
      console.error('POST /api/auth/login failed:', err);
      res.status(500).json({ error: 'Coordinator sign-in failed.' });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      revokeSessionToken(token);
      recordSecurityEvent('COORDINATOR_LOGOUT', 'coordinator', 'Coordinator session revoked');
    }
    res.json({ ok: true });
  });

  app.get('/api/security/summary', async (req, res) => {
    const envPasscode = getEnvCoordinatorPasscode();
    const storedHash = await store.getCoordinatorAuthHash();
    const token = extractBearerToken(req);
    const claims = token ? verifySessionToken(token) : null;
    const status = store.getDatabaseStatus();

    res.json({
      databaseEngine: status.engine,
      databaseProvider: status.provider,
      databaseTls: status.tlsEncrypted,
      coordinatorLockActive: Boolean(envPasscode || storedHash),
      parameterizedQueries: true,
      csvInjectionGuard: true,
      rateLimitingActive: true,
      sameOriginGuard: true,
      sessionAuthenticated: Boolean(claims),
      auditEvents: claims ? getSecurityAuditLog() : [],
    });
  });

  // --- REST API Routes ---

  app.get('/api/health', async (_req, res) => {
    try {
      const db = await store.checkDatabaseHealth();
      res.status(db.healthy ? 200 : 503).json({
        status: db.healthy ? 'ok' : 'degraded',
        database: db,
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({ status: 'degraded', timestamp: new Date().toISOString() });
    }
  });

  // Full state bootstrap for frontend
  app.get('/api/state', async (_req, res) => {
    try {
      const data = await store.getDataset();
      const validation = validateSchedule(
        data.schedule,
        data.courses,
        data.rooms,
        data.timeslots,
        data.enrollments,
        data.invigilators,
        data.wellnessConfig,
      );
      const preferences = await store.getEnrichedPreferences();
      const invigilatorWorkloads = computeInvigilatorWorkloads(
        data.schedule,
        data.invigilators,
        data.courses,
        data.rooms,
        data.timeslots,
      );
      res.json({
        ...data,
        preferences,
        invigilatorWorkloads,
        violations: validation.violations,
        roomUtilizationPct: validation.roomUtilizationPct,
      });
    } catch (err) {
      console.error('GET /api/state failed:', err);
      res.status(500).json({ error: 'Failed to load scheduling state.' });
    }
  });

  // Reset dataset back to university seed (Coordinator protected)
  app.post('/api/reset', requireCoordinator, heavyMutationLimiter, async (_req, res) => {
    try {
      const data = await store.resetToSeed();
      const validation = validateSchedule(
        data.schedule,
        data.courses,
        data.rooms,
        data.timeslots,
        data.enrollments,
        data.invigilators,
        data.wellnessConfig,
      );
      const preferences = await store.getEnrichedPreferences();
      const invigilatorWorkloads = computeInvigilatorWorkloads(
        data.schedule,
        data.invigilators,
        data.courses,
        data.rooms,
        data.timeslots,
      );
      recordSecurityEvent(
        'DATASET_RESET',
        'coordinator',
        `Restored baseline university seed (${data.courses.length} courses)`,
      );
      res.json({
        ...data,
        preferences,
        invigilatorWorkloads,
        violations: validation.violations,
        roomUtilizationPct: validation.roomUtilizationPct,
      });
    } catch (err) {
      console.error('POST /api/reset failed:', err);
      res.status(500).json({ error: 'Failed to reset dataset.' });
    }
  });

  // Update Student Wellness Rule Config (Coordinator protected)
  app.put('/api/wellness', requireCoordinator, async (req, res) => {
    try {
      const data = await store.getDataset();
      const validated = validateWellnessInput(req.body, data.wellnessConfig);
      if (!validated.ok) {
        res.status(400).json({ error: validated.error });
        return;
      }

      const updated = await store.setWellnessConfig(validated.config);
      const wellness = evaluateStudentWellness(
        data.schedule,
        data.timeslots,
        data.enrollments,
        updated,
      );

      if (data.lastSolverMetrics) {
        await store.setSchedule(data.schedule, {
          ...data.lastSolverMetrics,
          ...wellness,
        });
      }

      recordSecurityEvent(
        'WELLNESS_UPDATED',
        'coordinator',
        `Max ${updated.maxExamsPerDay}/day · Avoid back-to-back=${updated.avoidBackToBack}`,
      );
      res.json({
        wellnessConfig: updated,
        wellness,
      });
    } catch (err) {
      console.error('PUT /api/wellness failed:', err);
      res.status(500).json({ error: 'Failed to update wellness rules.' });
    }
  });

  // Run CSP Solver (Coordinator protected)
  app.post('/api/schedule/solve', requireCoordinator, heavyMutationLimiter, async (req, res) => {
    try {
      const { ignorePinned = false, wellnessConfig } = (req.body ?? {}) as {
        ignorePinned?: boolean;
        wellnessConfig?: Partial<WellnessConfig>;
      };
      const data = await store.getDataset();
      if (wellnessConfig) {
        const wCheck = validateWellnessInput(wellnessConfig, data.wellnessConfig);
        if (!wCheck.ok) {
          res.status(400).json({ error: wCheck.error });
          return;
        }
        await store.setWellnessConfig(wCheck.config);
      }
      const pinned = Boolean(ignorePinned) ? [] : data.schedule.filter((s) => s.isPinned);

      const result = solveScheduleCSP(
        data.courses,
        data.rooms,
        data.timeslots,
        data.enrollments,
        pinned,
        {
          approvedPreferences: data.preferences,
          invigilators: data.invigilators,
          students: data.students,
          wellnessConfig: data.wellnessConfig,
        },
      );

      if (result.metrics.solved || result.schedule.length > 0) {
        await store.applyOverriddenPreferences(result.overriddenPreferences);
        await store.setSchedule(result.schedule, result.metrics);
      }

      const preferences = await store.getEnrichedPreferences();
      const invigilatorWorkloads = computeInvigilatorWorkloads(
        result.schedule,
        data.invigilators,
        data.courses,
        data.rooms,
        data.timeslots,
      );
      recordSecurityEvent(
        'SOLVER_RUN',
        'coordinator',
        `Scheduled ${result.schedule.length} courses in ${result.metrics.solveTimeMs.toFixed(2)} ms (${result.violations.length} violations)`,
      );
      res.json({
        schedule: result.schedule,
        metrics: result.metrics,
        violations: result.violations,
        roomUtilizationPct: result.metrics.roomUtilizationPct,
        preferences,
        invigilatorWorkloads,
        wellnessConfig: data.wellnessConfig,
      });
    } catch (err) {
      console.error('POST /api/schedule/solve failed:', err);
      res.status(500).json({ error: 'CSP solver execution failed.' });
    }
  });

  // Emergency Room/Building/Slot Outage & Minimal-Disruption Repair (Coordinator protected)
  app.post('/api/schedule/repair', requireCoordinator, heavyMutationLimiter, async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        unavailableRoomIds?: unknown;
        unavailableBuildings?: unknown;
        unavailableTimeslotIds?: unknown;
        outageReason?: unknown;
      };
      const unavailableRoomIds = Array.isArray(body.unavailableRoomIds)
        ? body.unavailableRoomIds.slice(0, 50).map((id) => cleanId(id, 32)).filter(Boolean)
        : [];
      const unavailableBuildings = Array.isArray(body.unavailableBuildings)
        ? body.unavailableBuildings.slice(0, 50).map((b) => cleanText(b, 100)).filter(Boolean)
        : [];
      const unavailableTimeslotIds = Array.isArray(body.unavailableTimeslotIds)
        ? body.unavailableTimeslotIds.slice(0, 50).map((id) => cleanId(id, 32)).filter(Boolean)
        : [];

      if (
        unavailableRoomIds.length === 0 &&
        unavailableBuildings.length === 0 &&
        unavailableTimeslotIds.length === 0
      ) {
        res.status(400).json({
          error: 'Select at least one room, building, or time slot to simulate an outage.',
        });
        return;
      }

      const data = await store.getDataset();
      const reason = cleanText(body.outageReason, 240);
      const { solveResult, report } = repairScheduleOutage(
        data.schedule,
        data.courses,
        data.rooms,
        data.timeslots,
        data.enrollments,
        {
          unavailableRoomIds,
          unavailableBuildings,
          unavailableTimeslotIds,
          invigilators: data.invigilators,
          students: data.students,
          approvedPreferences: data.preferences,
          wellnessConfig: data.wellnessConfig,
          outageReason: reason || undefined,
        },
      );

      if (solveResult.metrics.solved || solveResult.schedule.length > 0) {
        await store.applyOverriddenPreferences(solveResult.overriddenPreferences);
        await store.setSchedule(solveResult.schedule, solveResult.metrics);
      }

      const preferences = await store.getEnrichedPreferences();
      const invigilatorWorkloads = computeInvigilatorWorkloads(
        solveResult.schedule,
        data.invigilators,
        data.courses,
        data.rooms,
        data.timeslots,
      );

      recordSecurityEvent(
        'OUTAGE_REPAIR',
        'coordinator',
        `Relocated ${report.repairedDeltas.length} impacted exams (${report.untouchedCount} locked)`,
      );

      res.json({
        schedule: solveResult.schedule,
        metrics: solveResult.metrics,
        violations: solveResult.violations,
        roomUtilizationPct: solveResult.metrics.roomUtilizationPct,
        preferences,
        invigilatorWorkloads,
        report,
      });
    } catch (err) {
      console.error('POST /api/schedule/repair failed:', err);
      res.status(500).json({ error: 'Emergency outage repair failed.' });
    }
  });

  // Validate a candidate schedule without persisting
  app.post('/api/schedule/validate', async (req, res) => {
    try {
      const checked = validateScheduleArray((req.body ?? {}).schedule);
      if (!checked.ok) {
        res.status(400).json({ error: checked.error });
        return;
      }
      const data = await store.getDataset();
      const courseIds = new Set(data.courses.map((c) => c.id));
      const roomIds = new Set(data.rooms.map((r) => r.id));
      const slotIds = new Set(data.timeslots.map((t) => t.id));
      const invIds = new Set(data.invigilators.map((i) => i.id));
      for (const s of checked.schedule) {
        if (!courseIds.has(s.courseId) || !slotIds.has(s.timeslotId) || !roomIds.has(s.roomId)) {
          res.status(400).json({ error: 'Schedule references an unknown course, time slot, or room.' });
          return;
        }
        if (s.invigilatorId && !invIds.has(s.invigilatorId)) {
          res.status(400).json({ error: 'Schedule references an unknown invigilator.' });
          return;
        }
        if (s.allocations?.some((a) => !roomIds.has(a.roomId) || (a.invigilatorId && !invIds.has(a.invigilatorId)))) {
          res.status(400).json({ error: 'Room allocation references an unknown room or invigilator.' });
          return;
        }
      }

      const validation = validateSchedule(
        checked.schedule,
        data.courses,
        data.rooms,
        data.timeslots,
        data.enrollments,
        data.invigilators,
        data.wellnessConfig,
      );
      res.json(validation);
    } catch (err) {
      console.error('POST /api/schedule/validate failed:', err);
      res.status(500).json({ error: 'Validation failed.' });
    }
  });

  // Save manual schedule adjustment / pin toggle / undo-redo snapshot (Coordinator protected)
  app.put('/api/schedule', requireCoordinator, async (req, res) => {
    try {
      const checked = validateScheduleArray((req.body ?? {}).schedule);
      if (!checked.ok) {
        res.status(400).json({ error: checked.error });
        return;
      }
      const data = await store.getDataset();
      const courseIds = new Set(data.courses.map((c) => c.id));
      const roomIds = new Set(data.rooms.map((r) => r.id));
      const slotIds = new Set(data.timeslots.map((t) => t.id));
      const invIds = new Set(data.invigilators.map((i) => i.id));
      for (const s of checked.schedule) {
        if (!courseIds.has(s.courseId) || !slotIds.has(s.timeslotId) || !roomIds.has(s.roomId)) {
          res.status(400).json({ error: 'Schedule references an unknown course, time slot, or room.' });
          return;
        }
        if (s.invigilatorId && !invIds.has(s.invigilatorId)) {
          res.status(400).json({ error: 'Schedule references an unknown invigilator.' });
          return;
        }
        if (s.allocations?.some((a) => !roomIds.has(a.roomId) || (a.invigilatorId && !invIds.has(a.invigilatorId)))) {
          res.status(400).json({ error: 'Room allocation references an unknown room or invigilator.' });
          return;
        }
      }

      const hydratedSchedule = hydrateAllocationStudentRanges(
        checked.schedule,
        data.courses,
        data.rooms,
        data.students,
        data.enrollments,
        data.invigilators,
      );
      const validation = validateSchedule(
        hydratedSchedule,
        data.courses,
        data.rooms,
        data.timeslots,
        data.enrollments,
        data.invigilators,
        data.wellnessConfig,
      );

      const usedInvSet = new Set<string>();
      for (const s of hydratedSchedule) {
        for (const a of getExamAllocations(s)) {
          if (a.invigilatorId) usedInvSet.add(a.invigilatorId);
        }
      }

      const prevMetrics = data.lastSolverMetrics;
      const updatedMetrics = {
        solveTimeMs: prevMetrics?.solveTimeMs ?? 0,
        backtracks: prevMetrics?.backtracks ?? 0,
        nodesVisited: prevMetrics?.nodesVisited ?? 0,
        prunedCount: prevMetrics?.prunedCount ?? 0,
        roomUtilizationPct: validation.roomUtilizationPct,
        totalSeatCapacityUsed: validation.totalSeatCapacityUsed,
        totalEnrolledSeats: validation.totalEnrolledSeats,
        conflictCount: validation.violations.length,
        scheduledCount: hydratedSchedule.length,
        totalCourses: data.courses.length,
        solved: validation.violations.length === 0 && hydratedSchedule.length === data.courses.length,
        preferencesHonoredPct: prevMetrics?.preferencesHonoredPct ?? 100,
        preferencesHonoredCount: prevMetrics?.preferencesHonoredCount ?? 0,
        approvedPreferencesCount: prevMetrics?.approvedPreferencesCount ?? 0,
        backToBackStudentCount: validation.backToBackStudentCount,
        overDailyLimitStudentCount: validation.overDailyLimitStudentCount,
        studentFatigueScore: validation.studentFatigueScore,
        splitCoursesCount: hydratedSchedule.filter((s) => getExamAllocations(s).length > 1).length,
        assignedInvigilatorsCount: usedInvSet.size,
      };

      await store.setSchedule(hydratedSchedule, updatedMetrics);
      const preferences = await store.getEnrichedPreferences();
      const invigilatorWorkloads = computeInvigilatorWorkloads(
        hydratedSchedule,
        data.invigilators,
        data.courses,
        data.rooms,
        data.timeslots,
      );
      recordSecurityEvent(
        'SCHEDULE_UPDATED',
        'coordinator',
        `Saved manual edit (${validation.violations.length} conflict alerts)`,
      );
      res.json({
        schedule: hydratedSchedule,
        metrics: updatedMetrics,
        violations: validation.violations,
        roomUtilizationPct: validation.roomUtilizationPct,
        preferences,
        invigilatorWorkloads,
      });
    } catch (err) {
      console.error('PUT /api/schedule failed:', err);
      res.status(500).json({ error: 'Failed to update schedule.' });
    }
  });

  // --- Collaborative Exam Preferences API ---
  app.get('/api/preferences', async (_req, res) => {
    try {
      const preferences = await store.getEnrichedPreferences();
      res.json({ preferences });
    } catch (err) {
      console.error('GET /api/preferences failed:', err);
      res.status(500).json({ error: 'Failed to load exam preferences.' });
    }
  });

  app.post('/api/preferences', publicSubmitLimiter, async (req, res) => {
    try {
      const validated = validatePreferenceInput(req.body);
      if (!validated.ok) {
        res.status(400).json({ error: validated.error });
        return;
      }

      const dataset = await store.getDataset();
      const courseExists = dataset.courses.some((c) => c.id === validated.data.courseId);
      const slotExists = dataset.timeslots.some((t) => t.id === validated.data.preferredTimeslotId);
      if (!courseExists || !slotExists) {
        res.status(400).json({ error: 'Referenced course or time slot does not exist.' });
        return;
      }
      if (
        validated.data.preferredRoomId &&
        !dataset.rooms.some((r) => r.id === validated.data.preferredRoomId)
      ) {
        res.status(400).json({ error: 'Referenced preferred room does not exist.' });
        return;
      }

      const created = await store.addPreference(validated.data);
      recordSecurityEvent(
        'PREFERENCE_SUBMITTED',
        validated.data.requesterRole.toLowerCase(),
        `Request #${created.id} submitted for ${created.courseCode}`,
      );

      res.status(201).json({
        preference: created,
        preCheck: {
          compatible: created.compatible,
          hints: created.compatibilityHints,
        },
      });
    } catch (err) {
      console.error('POST /api/preferences failed:', err);
      res.status(500).json({ error: 'Failed to submit exam preference.' });
    }
  });

  app.patch('/api/preferences/:id/status', requireCoordinator, async (req, res) => {
    try {
      const prefId = Number(req.params.id);
      if (!Number.isInteger(prefId) || prefId <= 0) {
        res.status(400).json({ error: 'Invalid preference ID.' });
        return;
      }

      const { status, resolutionNote } = (req.body ?? {}) as {
        status?: unknown;
        resolutionNote?: unknown;
      };
      const normalized = validatePreferenceStatus(status);
      if (!normalized) {
        res.status(400).json({ error: 'Invalid preference status.' });
        return;
      }

      const cleanNote =
        resolutionNote === null
          ? null
          : typeof resolutionNote === 'string'
            ? cleanText(resolutionNote, 300)
            : undefined;

      const updated = await store.updatePreferenceStatus(prefId, normalized, cleanNote);
      if (!updated) {
        res.status(404).json({ error: 'Preference request not found.' });
        return;
      }

      recordSecurityEvent(
        'PREFERENCE_DECISION',
        'coordinator',
        `Request #${prefId} (${updated.courseCode}) marked ${normalized}`,
      );
      res.json({ preference: updated });
    } catch (err) {
      console.error('PATCH /api/preferences/:id/status failed:', err);
      res.status(500).json({ error: 'Failed to update preference status.' });
    }
  });

  // Conflict Graph & 2D Conflict Matrix
  app.get('/api/conflict-graph', async (_req, res) => {
    try {
      const data = await store.getDataset();
      const structures = buildConflictStructures(data.courses, data.enrollments);
      res.json({
        nodes: structures.nodes,
        edges: structures.edges,
        matrixData: structures.matrixData,
      });
    } catch (err) {
      console.error('GET /api/conflict-graph failed:', err);
      res.status(500).json({ error: 'Failed to build conflict graph.' });
    }
  });

  // Benchmarks: Naive Backtracking vs MRV + Forward Checking
  app.get('/api/benchmarks', async (_req, res) => {
    try {
      const data = await store.getDataset();
      const report = generateBenchmarkReport(
        data.courses,
        data.rooms,
        data.timeslots,
        data.enrollments,
      );
      res.json(report);
    } catch (err) {
      console.error('GET /api/benchmarks failed:', err);
      res.status(500).json({ error: 'Failed to compute benchmarks.' });
    }
  });

  // --- CRUD: Courses (Coordinator protected) ---
  app.post('/api/courses', requireCoordinator, async (req, res) => {
    try {
      const validated = validateCourseInput(req.body);
      if (!validated.ok) {
        res.status(400).json({ error: validated.error });
        return;
      }
      const saved = await store.upsertCourse(validated.course);
      recordSecurityEvent('COURSE_SAVED', 'coordinator', `Saved course ${saved.code}`);
      res.status(201).json(saved);
    } catch (err) {
      console.error('POST /api/courses failed:', err);
      res.status(500).json({ error: 'Failed to save course.' });
    }
  });

  app.delete('/api/courses/:id', requireCoordinator, async (req, res) => {
    try {
      const id = cleanId(req.params.id, 32);
      if (!id) {
        res.status(400).json({ error: 'Invalid course ID.' });
        return;
      }
      await store.deleteCourse(id);
      recordSecurityEvent('COURSE_DELETED', 'coordinator', `Removed course ${id}`);
      res.json({ ok: true });
    } catch (err) {
      console.error('DELETE /api/courses failed:', err);
      res.status(500).json({ error: 'Failed to delete course.' });
    }
  });

  // --- CRUD: Rooms (Coordinator protected) ---
  app.post('/api/rooms', requireCoordinator, async (req, res) => {
    try {
      const validated = validateRoomInput(req.body);
      if (!validated.ok) {
        res.status(400).json({ error: validated.error });
        return;
      }
      const saved = await store.upsertRoom(validated.room);
      recordSecurityEvent('ROOM_SAVED', 'coordinator', `Saved room ${saved.name}`);
      res.status(201).json(saved);
    } catch (err) {
      console.error('POST /api/rooms failed:', err);
      res.status(500).json({ error: 'Failed to save room.' });
    }
  });

  app.delete('/api/rooms/:id', requireCoordinator, async (req, res) => {
    try {
      const id = cleanId(req.params.id, 32);
      if (!id) {
        res.status(400).json({ error: 'Invalid room ID.' });
        return;
      }
      await store.deleteRoom(id);
      recordSecurityEvent('ROOM_DELETED', 'coordinator', `Removed room ${id}`);
      res.json({ ok: true });
    } catch (err) {
      console.error('DELETE /api/rooms failed:', err);
      res.status(500).json({ error: 'Failed to delete room.' });
    }
  });

  // --- CRUD: Invigilators (Coordinator protected) ---
  app.post('/api/invigilators', requireCoordinator, async (req, res) => {
    try {
      const validated = validateInvigilatorInput(req.body);
      if (!validated.ok) {
        res.status(400).json({ error: validated.error });
        return;
      }
      const saved = await store.upsertInvigilator(validated.invigilator);
      recordSecurityEvent('PROCTOR_SAVED', 'coordinator', `Saved proctor ${saved.staffCode}`);
      res.status(201).json(saved);
    } catch (err) {
      console.error('POST /api/invigilators failed:', err);
      res.status(500).json({ error: 'Failed to save invigilator.' });
    }
  });

  app.delete('/api/invigilators/:id', requireCoordinator, async (req, res) => {
    try {
      const id = cleanId(req.params.id, 32);
      if (!id) {
        res.status(400).json({ error: 'Invalid invigilator ID.' });
        return;
      }
      await store.deleteInvigilator(id);
      recordSecurityEvent('PROCTOR_DELETED', 'coordinator', `Removed proctor ${id}`);
      res.json({ ok: true });
    } catch (err) {
      console.error('DELETE /api/invigilators failed:', err);
      res.status(500).json({ error: 'Failed to delete invigilator.' });
    }
  });

  // --- CRUD: Time Slots (Coordinator protected) ---
  app.post('/api/timeslots', requireCoordinator, async (req, res) => {
    try {
      const validated = validateTimeslotInput(req.body);
      if (!validated.ok) {
        res.status(400).json({ error: validated.error });
        return;
      }
      const saved = await store.upsertTimeslot(validated.slot);
      recordSecurityEvent('TIMESLOT_SAVED', 'coordinator', `Saved session ${saved.date} ${saved.startTime}`);
      res.status(201).json(saved);
    } catch (err) {
      console.error('POST /api/timeslots failed:', err);
      res.status(500).json({ error: 'Failed to save time slot.' });
    }
  });

  app.delete('/api/timeslots/:id', requireCoordinator, async (req, res) => {
    try {
      const id = cleanId(req.params.id, 32);
      if (!id) {
        res.status(400).json({ error: 'Invalid time slot ID.' });
        return;
      }
      await store.deleteTimeslot(id);
      recordSecurityEvent('TIMESLOT_DELETED', 'coordinator', `Removed time slot ${id}`);
      res.json({ ok: true });
    } catch (err) {
      console.error('DELETE /api/timeslots failed:', err);
      res.status(500).json({ error: 'Failed to delete time slot.' });
    }
  });

  // --- CRUD: Enrollments (Coordinator protected) ---
  app.post('/api/enrollments', requireCoordinator, async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const studentNumber = cleanText(body.studentNumber, 32);
      const studentName = cleanText(body.studentName, 140);
      const courseId = cleanId(body.courseId, 32);
      const major = cleanText(body.major, 100) || 'General';
      if (!studentNumber || !courseId) {
        res.status(400).json({ error: 'studentNumber and courseId are required.' });
        return;
      }
      const dataset = await store.getDataset();
      if (!dataset.courses.some((c) => c.id === courseId)) {
        res.status(400).json({ error: 'Referenced course does not exist.' });
        return;
      }
      await store.addEnrollment(studentNumber, studentName, courseId, major);
      recordSecurityEvent('ENROLLMENT_ADDED', 'coordinator', `Enrolled ${studentNumber} in ${courseId}`);
      res.status(201).json({ ok: true });
    } catch (err) {
      console.error('POST /api/enrollments failed:', err);
      res.status(500).json({ error: 'Failed to add enrollment.' });
    }
  });

  app.delete('/api/enrollments', requireCoordinator, async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const studentId = cleanId(body.studentId, 32);
      const courseId = cleanId(body.courseId, 32);
      if (!studentId || !courseId) {
        res.status(400).json({ error: 'studentId and courseId are required.' });
        return;
      }
      await store.removeEnrollment(studentId, courseId);
      recordSecurityEvent('ENROLLMENT_REMOVED', 'coordinator', `Removed ${studentId} from ${courseId}`);
      res.json({ ok: true });
    } catch (err) {
      console.error('DELETE /api/enrollments failed:', err);
      res.status(500).json({ error: 'Failed to remove enrollment.' });
    }
  });

  // --- Bulk CSV Import (Coordinator protected) ---
  app.post('/api/import', requireCoordinator, heavyMutationLimiter, async (req, res) => {
    try {
      const body = (req.body ?? {}) as { type?: unknown; rows?: unknown };
      const type = typeof body.type === 'string' ? body.type : '';
      if (!['courses', 'rooms', 'timeslots', 'enrollments'].includes(type) || !Array.isArray(body.rows)) {
        res.status(400).json({ error: 'Invalid CSV import payload.' });
        return;
      }
      if (body.rows.length > 1000) {
        res.status(400).json({ error: 'CSV import limited to 1000 rows per batch.' });
        return;
      }
      const sanitizedRows: Record<string, string>[] = body.rows
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
        .map((r) => {
          const cleanRow: Record<string, string> = {};
          for (const [k, v] of Object.entries(r).slice(0, 30)) {
            if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
            const key = cleanText(k, 48).toLowerCase();
            if (key) {
              cleanRow[key] = cleanText(String(v ?? ''), 200);
            }
          }
          return cleanRow;
        });

      const imported = await store.bulkImport(
        type as 'courses' | 'rooms' | 'timeslots' | 'enrollments',
        sanitizedRows,
      );
      recordSecurityEvent('BULK_IMPORT', 'coordinator', `Imported ${imported} ${type} records`);
      res.json({ ok: true, imported });
    } catch (err) {
      console.error('POST /api/import failed:', err);
      res.status(500).json({ error: 'CSV bulk import failed.' });
    }
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  // --- Vite / Static Frontend Serving ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

 app.listen(port, '0.0.0.0', () => {
    console.log(`ExamFlow server running at http://localhost:${port}`);
  });

}

startServer().catch((err) => {
  console.error('Failed to start ExamFlow server:', err);
  process.exit(1);
});
