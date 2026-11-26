import type { ApplicationStatus, Prisma, Role } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors";
import { ownJob } from "./job.service";

/** Allowed moves. Rejected and hired are final. */
const NEXT: Record<ApplicationStatus, ApplicationStatus[]> = {
  APPLIED: ["SHORTLISTED", "REJECTED"],
  SHORTLISTED: ["HIRED", "REJECTED"],
  REJECTED: [],
  HIRED: [],
};

export async function apply(jobId: string, seekerId: string, resumePath: string, coverNote?: string) {
  const job = await prisma.job.findUnique({ where: { id: jobId }, include: { company: { select: { approved: true } } } });
  if (!job || !job.company.approved) throw notFound("Job");
  if (job.status !== "OPEN") throw badRequest("This job is closed");
  try {
    return await prisma.application.create({
      data: { jobId, seekerId, resumePath, coverNote },
      select: { id: true, jobId: true, status: true, coverNote: true, appliedAt: true },
    });
  } catch (e) {
    if ((e as Prisma.PrismaClientKnownRequestError).code === "P2002") throw conflict("You have already applied to this job");
    throw e;
  }
}

export async function myApplications(seekerId: string) {
  return prisma.application.findMany({
    where: { seekerId }, orderBy: { appliedAt: "desc" },
    select: {
      id: true, status: true, coverNote: true, appliedAt: true, updatedAt: true,
      job: { select: { id: true, title: true, city: true, status: true, company: { select: { name: true } } } },
    },
  });
}

export async function applicantsForJob(jobId: string, userId: string, role: Role, q: { status?: ApplicationStatus; page: number; limit: number }) {
  await ownJob(jobId, userId, role);
  const where = { jobId, ...(q.status && { status: q.status }) };
  const [total, data] = await prisma.$transaction([
    prisma.application.count({ where }),
    prisma.application.findMany({
      where, orderBy: { appliedAt: "asc" }, skip: (q.page - 1) * q.limit, take: q.limit,
      select: { id: true, status: true, coverNote: true, appliedAt: true, seeker: { select: { id: true, name: true, email: true } } },
    }),
  ]);
  return { data, meta: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) } };
}

async function loadWithOwner(appId: string) {
  const app = await prisma.application.findUnique({ where: { id: appId }, include: { job: { include: { company: true } } } });
  if (!app) throw notFound("Application");
  return app;
}

export async function setStatus(appId: string, userId: string, role: Role, status: ApplicationStatus) {
  const app = await loadWithOwner(appId);
  if (role !== "ADMIN" && app.job.company.ownerId !== userId) throw forbidden("This application is for another company's job");
  if (!NEXT[app.status].includes(status)) throw badRequest(`Cannot move an application from ${app.status} to ${status}`);
  return prisma.application.update({ where: { id: appId }, data: { status }, select: { id: true, status: true, updatedAt: true } });
}

/** Seeker may withdraw only before the employer acts on it. Returns the file to delete. */
export async function withdraw(appId: string, seekerId: string) {
  const app = await loadWithOwner(appId);
  if (app.seekerId !== seekerId) throw notFound("Application");
  if (app.status !== "APPLIED") throw badRequest("The employer has already acted on this application");
  await prisma.application.delete({ where: { id: appId } });
  return app.resumePath;
}

/** Resume file: the seeker who sent it, the employer who owns the job, or an admin. */
export async function resumeFor(appId: string, userId: string, role: Role) {
  const app = await loadWithOwner(appId);
  const allowed = role === "ADMIN" || app.seekerId === userId || app.job.company.ownerId === userId;
  if (!allowed) throw notFound("Application");
  return app.resumePath;
}
