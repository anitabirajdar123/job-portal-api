import { Router } from "express";
import rateLimit from "express-rate-limit";
import { asyncHandler as h, validate } from "../middleware/validate";
import { optionalAuth, requireAuth, requireRole } from "../middleware/auth";
import { resumeUpload } from "../middleware/upload";
import * as S from "../validators/schemas";
import * as auth from "../controllers/auth.controller";
import * as jobs from "../controllers/job.controller";
import * as apps from "../controllers/application.controller";
import * as admin from "../controllers/admin.controller";
import { env } from "../lib/env";

export const api = Router();

// Slow down password guessing: 20 tries per 15 minutes per IP on login/register.
const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: env.NODE_ENV === "test" ? 10_000 : 20, standardHeaders: "draft-7", legacyHeaders: false });

// ---------- Auth ----------
api.post("/auth/register", authLimiter, validate({ body: S.registerBody }), h(auth.register));
api.post("/auth/login", authLimiter, validate({ body: S.loginBody }), h(auth.login));
api.post("/auth/refresh", validate({ body: S.refreshBody }), h(auth.refresh));
api.post("/auth/logout", validate({ body: S.refreshBody }), h(auth.logout));
api.get("/auth/me", requireAuth, h(auth.me));

// ---------- Jobs ----------
api.get("/jobs", validate({ query: S.listJobsQuery }), h(jobs.list));
api.get("/jobs/mine", requireAuth, requireRole("EMPLOYER"), h(jobs.mine));
api.get("/jobs/:id", validate({ params: S.idParam }), optionalAuth, h(jobs.get));
api.post("/jobs", requireAuth, requireRole("EMPLOYER"), validate({ body: S.createJobBody }), h(jobs.create));
api.patch("/jobs/:id", requireAuth, requireRole("EMPLOYER", "ADMIN"), validate({ params: S.idParam, body: S.updateJobBody }), h(jobs.update));
api.delete("/jobs/:id", requireAuth, requireRole("EMPLOYER", "ADMIN"), validate({ params: S.idParam }), h(jobs.close));

// ---------- Applications ----------
api.post("/jobs/:id/apply", requireAuth, requireRole("SEEKER"), validate({ params: S.idParam }), resumeUpload, h(apps.apply));
api.get("/jobs/:id/applications", requireAuth, requireRole("EMPLOYER", "ADMIN"), validate({ params: S.idParam, query: S.listApplicantsQuery }), h(apps.forJob));
api.get("/applications/me", requireAuth, requireRole("SEEKER"), h(apps.mine));
api.patch("/applications/:id", requireAuth, requireRole("EMPLOYER", "ADMIN"), validate({ params: S.idParam, body: S.applicationStatusBody }), h(apps.setStatus));
api.delete("/applications/:id", requireAuth, requireRole("SEEKER"), validate({ params: S.idParam }), h(apps.withdraw));
api.get("/applications/:id/resume", requireAuth, validate({ params: S.idParam }), h(apps.resume));

// ---------- Admin ----------
api.use("/admin", requireAuth, requireRole("ADMIN"));
api.get("/admin/stats", h(admin.stats));
api.get("/admin/companies", validate({ query: S.companiesQuery }), h(admin.companies));
api.patch("/admin/companies/:id", validate({ params: S.idParam, body: S.approveBody }), h(admin.approveCompany));
api.patch("/admin/users/:id", validate({ params: S.idParam, body: S.blockBody }), h(admin.blockUser));
