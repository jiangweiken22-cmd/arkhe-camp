import crypto from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import type { PillarType } from "../../contracts/tutor-api.js";
import {
  atomicWriteJson,
  isMentorOrAdmin,
  safeReadJson,
  sendJsonResponse,
  VALID_PILLAR_IDS,
  type CatalogCourse,
  type CatalogStudioService,
} from "./catalog-studio.js";
import { TutorHttpError } from "./engine.js";
import { escapePbFilter, type PbUser, type PocketBaseClient } from "./pb.js";

// ==================== Data Contracts ====================

export type AssignmentStatus = "assigned" | "in_progress" | "completed";
export type EnrollmentStatus = "enrolled" | "in_progress" | "completed";

export interface CourseAssignment {
  id: string;
  mentor_id: string;
  mentor_name: string;
  student_id: string;
  student_name: string;
  course_id: string;
  pillar_type: PillarType;
  status: AssignmentStatus;
  progress_pct: number;
  due_date?: string;
  mentor_note?: string;
  student_note?: string;
  assigned_at: string;
  completed_at?: string;
  updated_at: string;
}

export interface CourseEnrollment {
  id: string;
  user_id: string;
  course_id: string;
  pillar_type: PillarType;
  status: EnrollmentStatus;
  progress_pct: number;
  enrolled_at: string;
  updated_at: string;
}

export interface EnrichedAssignment extends CourseAssignment {
  course: CatalogCourse | null;
}

export interface EnrichedEnrollment extends CourseEnrollment {
  course: CatalogCourse | null;
}

export interface PillarCurriculumStat {
  assigned: number;
  enrolled: number;
  completed: number;
}

export interface MyCurriculumResponse {
  user_id: string;
  assigned: EnrichedAssignment[];
  enrolled: EnrichedEnrollment[];
  stats: {
    assigned_total: number;
    assigned_completed: number;
    enrolled_total: number;
    enrolled_completed: number;
    by_pillar: Record<PillarType, PillarCurriculumStat>;
  };
}

export interface AssignmentsEnrollmentsConfig {
  storageDir: string;
  catalogService: CatalogStudioService;
  pb?: PocketBaseClient | null;
}

// ==================== Service ====================

export class AssignmentsEnrollmentsService {
  private readonly assignmentsFile: string;
  private readonly enrollmentsFile: string;
  private readonly catalogService: CatalogStudioService;
  private readonly pb: PocketBaseClient | null;

  private assignments: CourseAssignment[];
  private enrollments: CourseEnrollment[];

  constructor(cfg: AssignmentsEnrollmentsConfig) {
    this.assignmentsFile = path.join(cfg.storageDir, "course-assignments.json");
    this.enrollmentsFile = path.join(cfg.storageDir, "course-enrollments.json");
    this.catalogService = cfg.catalogService;
    this.pb = cfg.pb ?? null;
    this.assignments = safeReadJson<CourseAssignment[]>(this.assignmentsFile, []);
    this.enrollments = safeReadJson<CourseEnrollment[]>(this.enrollmentsFile, []);
  }

  private persistAssignments(): void {
    atomicWriteJson(this.assignmentsFile, this.assignments);
  }

  private persistEnrollments(): void {
    atomicWriteJson(this.enrollmentsFile, this.enrollments);
  }

  private inferPillar(courseId: string, fallback?: string): PillarType {
    const course = this.catalogService.getCourseById(courseId);
    if (course) return course.pillar_type;
    if (fallback && VALID_PILLAR_IDS.has(fallback)) return fallback as PillarType;
    if (courseId.startsWith("REQ-")) return "core_required";
    if (courseId.startsWith("KNW-")) return "knowledge_frontier";
    if (courseId.startsWith("EXT-")) return "cross_disciplinary";
    if (courseId.startsWith("SEM-")) return "case_seminar";
    if (courseId.startsWith("DEB-")) return "structured_debate";
    if (courseId.startsWith("LAB-")) return "lab_practicum";
    return "elective";
  }

  private async syncAssignmentToPb(rec: CourseAssignment): Promise<void> {
    if (!this.pb) return;
    try {
      const payload = {
        assignment_id: rec.id,
        mentor_id: rec.mentor_id,
        mentor_name: rec.mentor_name,
        student_id: rec.student_id,
        student_name: rec.student_name,
        course_id: rec.course_id,
        pillar_type: rec.pillar_type,
        status: rec.status,
        progress_pct: rec.progress_pct,
        due_date: rec.due_date || "",
        mentor_note: rec.mentor_note || "",
        student_note: rec.student_note || "",
        assigned_at: rec.assigned_at,
        completed_at: rec.completed_at || "",
      };
      const existing = await this.pb.listRecords<{ id: string }>("course_assignments", {
        filter: `assignment_id = "${escapePbFilter(rec.id)}"`,
        perPage: 1,
      });
      if (existing[0]) {
        await this.pb.updateRecord("course_assignments", existing[0].id, payload);
      } else {
        await this.pb.createRecord("course_assignments", payload);
      }
    } catch {
      // Graceful local fallback
    }
  }

  private async syncEnrollmentToPb(rec: CourseEnrollment): Promise<void> {
    if (!this.pb) return;
    try {
      const payload = {
        enrollment_id: rec.id,
        user_id: rec.user_id,
        course_id: rec.course_id,
        pillar_type: rec.pillar_type,
        status: rec.status,
        progress_pct: rec.progress_pct,
        enrolled_at: rec.enrolled_at,
        updated_at: rec.updated_at,
      };
      const existing = await this.pb.listRecords<{ id: string }>("course_enrollments", {
        filter: `enrollment_id = "${escapePbFilter(rec.id)}"`,
        perPage: 1,
      });
      if (existing[0]) {
        await this.pb.updateRecord("course_enrollments", existing[0].id, payload);
      } else {
        await this.pb.createRecord("course_enrollments", payload);
      }
    } catch {
      // Graceful local fallback
    }
  }

  private async deleteEnrollmentFromPb(enrollmentId: string): Promise<void> {
    if (!this.pb) return;
    try {
      const existing = await this.pb.listRecords<{ id: string }>("course_enrollments", {
        filter: `enrollment_id = "${escapePbFilter(enrollmentId)}"`,
        perPage: 1,
      });
      if (existing[0]) {
        await this.pb.request("DELETE", `/api/collections/course_enrollments/records/${encodeURIComponent(existing[0].id)}`);
      }
    } catch {
      // Graceful local fallback
    }
  }

  public async createAssignments(
    user: PbUser,
    body: Record<string, unknown>,
  ): Promise<{ created_count: number; items: EnrichedAssignment[] }> {
    if (!isMentorOrAdmin(user)) {
      throw new TutorHttpError(403, "FORBIDDEN", "仅导师（mentor）或管理员可批量指派课程");
    }

    const studentId = String(body.student_id || "").trim();
    if (!studentId) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少必填字段 student_id");
    }
    const studentName = String(body.student_name || studentId).trim();

    let rawCourseIds: string[] = [];
    if (Array.isArray(body.course_ids)) {
      rawCourseIds = body.course_ids.map((x) => String(x || "").trim()).filter(Boolean);
    } else if (typeof body.course_id === "string" && body.course_id.trim()) {
      rawCourseIds = [body.course_id.trim()];
    }
    const courseIds = Array.from(new Set(rawCourseIds));
    if (courseIds.length === 0) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "course_ids 必须包含至少 1 门课程 ID");
    }
    if (courseIds.length > 50) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "单次最多批量指派 50 门课程");
    }

    const dueDate = typeof body.due_date === "string" && body.due_date.trim() ? body.due_date.trim() : undefined;
    const mentorNote =
      typeof body.mentor_note === "string" && body.mentor_note.trim() ? body.mentor_note.trim() : undefined;
    const now = new Date().toISOString();

    const affected: CourseAssignment[] = [];
    let createdCount = 0;

    for (const courseId of courseIds) {
      const existingIdx = this.assignments.findIndex(
        (a) => a.student_id === studentId && a.course_id === courseId,
      );
      if (existingIdx >= 0) {
        const updated: CourseAssignment = {
          ...this.assignments[existingIdx],
          mentor_id: user.id,
          mentor_name: user.name || user.id,
          student_name: studentName,
          ...(dueDate !== undefined ? { due_date: dueDate } : {}),
          ...(mentorNote !== undefined ? { mentor_note: mentorNote } : {}),
          updated_at: now,
        };
        this.assignments[existingIdx] = updated;
        affected.push(updated);
      } else {
        const rec: CourseAssignment = {
          id: `asg_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`,
          mentor_id: user.id,
          mentor_name: user.name || user.id,
          student_id: studentId,
          student_name: studentName,
          course_id: courseId,
          pillar_type: this.inferPillar(courseId, typeof body.pillar_type === "string" ? body.pillar_type : undefined),
          status: "assigned",
          progress_pct: 0,
          ...(dueDate ? { due_date: dueDate } : {}),
          ...(mentorNote ? { mentor_note: mentorNote } : {}),
          assigned_at: now,
          updated_at: now,
        };
        this.assignments.unshift(rec);
        affected.push(rec);
        createdCount += 1;
      }
    }

    this.persistAssignments();
    for (const rec of affected) {
      await this.syncAssignmentToPb(rec);
    }

    return {
      created_count: createdCount,
      items: affected.map((a) => ({
        ...a,
        course: this.catalogService.getCourseById(a.course_id),
      })),
    };
  }

  public listAssignments(
    user: PbUser,
    filters: { student_id?: string; mentor_id?: string; status?: string },
  ): EnrichedAssignment[] {
    const mentor = isMentorOrAdmin(user);
    const studentFilter = filters.student_id?.trim() || "";
    const mentorFilter = filters.mentor_id?.trim() || "";
    const statusFilter = filters.status?.trim() || "";

    return this.assignments
      .filter((a) => {
        if (!mentor && a.student_id !== user.id) return false;
        if (studentFilter && a.student_id !== studentFilter) return false;
        if (mentorFilter && a.mentor_id !== mentorFilter) return false;
        if (statusFilter && statusFilter !== "all" && a.status !== statusFilter) return false;
        return true;
      })
      .map((a) => ({
        ...a,
        course: this.catalogService.getCourseById(a.course_id),
      }));
  }

  public async updateAssignment(
    user: PbUser,
    assignmentId: string,
    body: Record<string, unknown>,
  ): Promise<EnrichedAssignment> {
    const idx = this.assignments.findIndex((a) => a.id === assignmentId);
    if (idx < 0) {
      throw new TutorHttpError(404, "NOT_FOUND", `未找到课程指派记录: ${assignmentId}`);
    }
    const prev = this.assignments[idx];
    const mentor = isMentorOrAdmin(user);
    if (!mentor && prev.student_id !== user.id) {
      throw new TutorHttpError(403, "FORBIDDEN", "无权修改其他学员的课程指派记录");
    }

    let nextStatus = prev.status;
    if (body.status !== undefined) {
      const s = String(body.status).trim();
      if (s !== "assigned" && s !== "in_progress" && s !== "completed") {
        throw new TutorHttpError(400, "VALIDATION_ERROR", `非法指派状态 status: ${s}`);
      }
      nextStatus = s;
    }

    let nextProgress = prev.progress_pct;
    if (body.progress_pct !== undefined) {
      const p = Number(body.progress_pct);
      if (!Number.isFinite(p) || p < 0 || p > 100) {
        throw new TutorHttpError(400, "VALIDATION_ERROR", "progress_pct 必须在 0 到 100 之间");
      }
      nextProgress = Math.round(p);
    } else if (nextStatus === "completed") {
      nextProgress = 100;
    } else if (nextStatus === "in_progress" && nextProgress === 0) {
      nextProgress = 25;
    }

    const now = new Date().toISOString();
    const updated: CourseAssignment = {
      ...prev,
      status: nextStatus,
      progress_pct: nextProgress,
      ...(typeof body.student_note === "string" ? { student_note: body.student_note.trim() } : {}),
      ...(mentor && typeof body.mentor_note === "string" ? { mentor_note: body.mentor_note.trim() } : {}),
      ...(mentor && typeof body.due_date === "string" ? { due_date: body.due_date.trim() || undefined } : {}),
      ...(nextStatus === "completed" ? { completed_at: prev.completed_at || now } : {}),
      updated_at: now,
    };

    this.assignments[idx] = updated;
    this.persistAssignments();
    await this.syncAssignmentToPb(updated);

    return {
      ...updated,
      course: this.catalogService.getCourseById(updated.course_id),
    };
  }

  public async enrollCourse(
    user: PbUser,
    body: Record<string, unknown>,
  ): Promise<{ enrollment: EnrichedEnrollment; already_enrolled: boolean }> {
    const requestedUserId =
      typeof body.user_id === "string" && body.user_id.trim() ? body.user_id.trim() : user.id;
    if (requestedUserId !== user.id && !isMentorOrAdmin(user)) {
      throw new TutorHttpError(403, "FORBIDDEN", "不允许代其他学员执行选课操作");
    }

    const courseId = String(body.course_id || "").trim();
    if (!courseId) {
      throw new TutorHttpError(400, "VALIDATION_ERROR", "缺少必填字段 course_id");
    }

    const existing = this.enrollments.find(
      (e) => e.user_id === requestedUserId && e.course_id === courseId,
    );
    if (existing) {
      return {
        enrollment: { ...existing, course: this.catalogService.getCourseById(existing.course_id) },
        already_enrolled: true,
      };
    }

    const now = new Date().toISOString();
    const rec: CourseEnrollment = {
      id: `enr_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`,
      user_id: requestedUserId,
      course_id: courseId,
      pillar_type: this.inferPillar(courseId),
      status: "enrolled",
      progress_pct: 0,
      enrolled_at: now,
      updated_at: now,
    };

    this.enrollments.unshift(rec);
    this.persistEnrollments();
    await this.syncEnrollmentToPb(rec);

    return {
      enrollment: { ...rec, course: this.catalogService.getCourseById(rec.course_id) },
      already_enrolled: false,
    };
  }

  public async dropEnrollment(
    user: PbUser,
    courseId: string,
    requestedUserId?: string,
  ): Promise<{ deleted: true; course_id: string; user_id: string }> {
    const targetUserId = requestedUserId?.trim() || user.id;
    if (targetUserId !== user.id && !isMentorOrAdmin(user)) {
      throw new TutorHttpError(403, "FORBIDDEN", "不允许代其他学员退选课程");
    }

    const cleanedCourseId = courseId.trim();
    const idx = this.enrollments.findIndex(
      (e) => e.user_id === targetUserId && (e.course_id === cleanedCourseId || e.id === cleanedCourseId),
    );
    if (idx < 0) {
      throw new TutorHttpError(404, "NOT_FOUND", `未找到选课记录: ${cleanedCourseId}`);
    }

    const [removed] = this.enrollments.splice(idx, 1);
    this.persistEnrollments();
    await this.deleteEnrollmentFromPb(removed.id);

    return {
      deleted: true,
      course_id: removed.course_id,
      user_id: targetUserId,
    };
  }

  public getMyCurriculum(user: PbUser, requestedUserId?: string): MyCurriculumResponse {
    const targetUserId = requestedUserId?.trim() || user.id;
    if (targetUserId !== user.id && !isMentorOrAdmin(user)) {
      throw new TutorHttpError(403, "FORBIDDEN", "无权查看其他学员的课表");
    }

    const assigned: EnrichedAssignment[] = this.assignments
      .filter((a) => a.student_id === targetUserId)
      .map((a) => ({
        ...a,
        course: this.catalogService.getCourseById(a.course_id),
      }));

    const enrolled: EnrichedEnrollment[] = this.enrollments
      .filter((e) => e.user_id === targetUserId)
      .map((e) => ({
        ...e,
        course: this.catalogService.getCourseById(e.course_id),
      }));

    const byPillar: Record<PillarType, PillarCurriculumStat> = {
      core_required: { assigned: 0, enrolled: 0, completed: 0 },
      elective: { assigned: 0, enrolled: 0, completed: 0 },
      knowledge_frontier: { assigned: 0, enrolled: 0, completed: 0 },
      cross_disciplinary: { assigned: 0, enrolled: 0, completed: 0 },
      case_seminar: { assigned: 0, enrolled: 0, completed: 0 },
      structured_debate: { assigned: 0, enrolled: 0, completed: 0 },
      lab_practicum: { assigned: 0, enrolled: 0, completed: 0 },
    };

    let assignedCompleted = 0;
    for (const a of assigned) {
      const p = a.course?.pillar_type ?? a.pillar_type;
      byPillar[p].assigned += 1;
      if (a.status === "completed") {
        assignedCompleted += 1;
        byPillar[p].completed += 1;
      }
    }

    let enrolledCompleted = 0;
    for (const e of enrolled) {
      const p = e.course?.pillar_type ?? e.pillar_type;
      byPillar[p].enrolled += 1;
      if (e.status === "completed") {
        enrolledCompleted += 1;
        byPillar[p].completed += 1;
      }
    }

    return {
      user_id: targetUserId,
      assigned,
      enrolled,
      stats: {
        assigned_total: assigned.length,
        assigned_completed: assignedCompleted,
        enrolled_total: enrolled.length,
        enrolled_completed: enrolledCompleted,
        by_pillar: byPillar,
      },
    };
  }
}

// ==================== HTTP Route Dispatcher ====================

export async function handleAssignmentsEnrollmentsRoute(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
  url: URL,
  service: AssignmentsEnrollmentsService,
  readJson: () => Promise<Record<string, unknown>>,
  resolveUser: (body: Record<string, unknown>) => Promise<PbUser>,
): Promise<boolean> {
  const stripped = pathname.replace(/^\/(?:api|v1)\/tutor/, "");

  // 1. POST /assignments (mentor batch assign)
  if (req.method === "POST" && stripped === "/assignments") {
    const body = await readJson();
    const user = await resolveUser(body);
    const out = await service.createAssignments(user, body);
    sendJsonResponse(res, 200, out);
    return true;
  }

  // 2. GET /assignments
  if (req.method === "GET" && stripped === "/assignments") {
    const user = await resolveUser({});
    const items = service.listAssignments(user, {
      student_id: url.searchParams.get("student_id") || undefined,
      mentor_id: url.searchParams.get("mentor_id") || undefined,
      status: url.searchParams.get("status") || undefined,
    });
    sendJsonResponse(res, 200, { total: items.length, items });
    return true;
  }

  // 3. PATCH /assignments/:id
  const asgPatchMatch = /^\/assignments\/([^/]+)$/.exec(stripped);
  if (req.method === "PATCH" && asgPatchMatch) {
    const body = await readJson();
    const user = await resolveUser(body);
    const assignment = await service.updateAssignment(user, decodeURIComponent(asgPatchMatch[1]), body);
    sendJsonResponse(res, 200, { assignment });
    return true;
  }

  // 4. POST /enrollments
  if (req.method === "POST" && stripped === "/enrollments") {
    const body = await readJson();
    const user = await resolveUser(body);
    const out = await service.enrollCourse(user, body);
    sendJsonResponse(res, 200, out);
    return true;
  }

  // 5. DELETE /enrollments/:courseId
  const enrDeleteMatch = /^\/enrollments\/([^/]+)$/.exec(stripped);
  if (req.method === "DELETE" && enrDeleteMatch) {
    const user = await resolveUser({});
    const courseId = decodeURIComponent(enrDeleteMatch[1]);
    const requestedUserId = url.searchParams.get("user_id") || undefined;
    const out = await service.dropEnrollment(user, courseId, requestedUserId);
    sendJsonResponse(res, 200, out);
    return true;
  }

  // 6. GET /my-curriculum
  if (req.method === "GET" && stripped === "/my-curriculum") {
    const user = await resolveUser({});
    const requestedUserId = url.searchParams.get("user_id") || undefined;
    const out = service.getMyCurriculum(user, requestedUserId);
    sendJsonResponse(res, 200, out);
    return true;
  }

  return false;
}
