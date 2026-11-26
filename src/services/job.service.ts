import type { Prisma, Role } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "../lib/prisma";
import { badRequest, forbidden, notFound } from "../lib/errors";
import type { createJobBody, ListJobsQuery, updateJobBody } from "../validators/schemas";

const jobPublic = {
  id: true, title: true, description: true, skills: true, city: true, type: true, salaryMin: true, salaryMax: true,
  status: true, createdAt: true, updatedAt: true,
  company: { select: { id: true, name: true, city: true, website: true } },
} satisfies Prisma.JobSelect;

/** Public search: only OPEN jobs of approved companies. Filters, sorting and pagination. */
export async function listJobs(q: ListJobsQuery) {
  const where: Prisma.JobWhereInput = {
    status: "OPEN",
    company: { approved: true },
    ...(q.city && { city: { equals: q.city, mode: "insensitive" } }),
    ...(q.type && { type: q.type }),
    ...(q.minSalary != null && { salaryMax: { gte: q.minSalary } }),
    ...(q.skills?.length && { skills: { hasSome: q.skills } }),
    ...(q.search && {
      OR: [
        { title: { contains: q.search, mode: "insensitive" } },
        { description: { contains: q.search, mode: "insensitive" } },
        { skills: { has: q.search } },
      ],
    }),
  };
  const field = q.sort.replace("-", "") as "createdAt" | "salaryMax";
  const dir = q.sort.startsWith("-") ? "desc" : "asc";
  const [total, data] = await prisma.$transaction([
    prisma.job.count({ where }),
    prisma.job.findMany({
      where, select: jobPublic, skip: (q.page - 1) * q.limit, take: q.limit,
      // Jobs without a salary go to the end of a salary sort. createdAt is never empty.
      orderBy: [field === "salaryMax" ? { salaryMax: { sort: dir, nulls: "last" } } : { createdAt: dir }, { id: "asc" }],
    }),
  ]);
  return { data, meta: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) } };
}

/** A closed job, or one from an unapproved company, is visible only to its owner and admins. */
export async function getJob(id: string, viewer?: { id: string; role: Role }) {
  const job = await prisma.job.findUnique({ where: { id }, select: { ...jobPublic, company: { select: { ...jobPublic.company.select, ownerId: true, approved: true } } } });
  if (!job) throw notFound("Job");
  const isOwner = viewer && job.company.ownerId === viewer.id;
  const isPublic = job.status === "OPEN" && job.company.approved;
  if (!isPublic && !isOwner && viewer?.role !== "ADMIN") throw notFound("Job");
  const { ownerId: _o, approved: _a, ...company } = job.company;
  void _o; void _a;
  return { ...job, company };
}

async function ownCompany(userId: string) {
  const company = await prisma.company.findUnique({ where: { ownerId: userId } });
  if (!company) throw forbidden("Create a company profile first");
  return company;
}

async function ownJob(jobId: string, userId: string, role: Role) {
  const job = await prisma.job.findUnique({ where: { id: jobId }, include: { company: true } });
  if (!job) throw notFound("Job");
  if (role !== "ADMIN" && job.company.ownerId !== userId) throw forbidden("This job belongs to another company");
  return job;
}

export async function createJob(userId: string, input: z.infer<typeof createJobBody>) {
  const company = await ownCompany(userId);
  if (!company.approved) throw forbidden("Your company is waiting for admin approval before it can post jobs");
  return prisma.job.create({ data: { ...input, companyId: company.id }, select: jobPublic });
}

export async function updateJob(jobId: string, userId: string, role: Role, input: z.infer<typeof updateJobBody>) {
  const job = await ownJob(jobId, userId, role);
  const min = input.salaryMin ?? job.salaryMin, max = input.salaryMax ?? job.salaryMax;
  if (min != null && max != null && min > max) throw badRequest("salaryMin cannot be more than salaryMax");
  return prisma.job.update({ where: { id: jobId }, data: input, select: jobPublic });
}

/** "Delete" closes the job: applications and history stay. */
export async function closeJob(jobId: string, userId: string, role: Role) {
  await ownJob(jobId, userId, role);
  return prisma.job.update({ where: { id: jobId }, data: { status: "CLOSED" }, select: jobPublic });
}

export async function myJobs(userId: string) {
  const company = await ownCompany(userId);
  const jobs = await prisma.job.findMany({
    where: { companyId: company.id }, orderBy: { createdAt: "desc" },
    select: { ...jobPublic, _count: { select: { applications: true } } },
  });
  return jobs.map(({ _count, ...j }) => ({ ...j, applicationCount: _count.applications }));
}

export { ownJob };
