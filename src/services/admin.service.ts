import { prisma } from "../lib/prisma";
import { badRequest, notFound } from "../lib/errors";

export async function stats() {
  const since = new Date(Date.now() - 7 * 86400_000);
  const [users, byRole, companies, pendingCompanies, jobs, openJobs, applications, byStatus, newApps] = await prisma.$transaction([
    prisma.user.count(),
    prisma.user.groupBy({ by: ["role"], _count: { _all: true }, orderBy: { role: "asc" } }),
    prisma.company.count(),
    prisma.company.count({ where: { approved: false } }),
    prisma.job.count(),
    prisma.job.count({ where: { status: "OPEN" } }),
    prisma.application.count(),
    prisma.application.groupBy({ by: ["status"], _count: { _all: true }, orderBy: { status: "asc" } }),
    prisma.application.count({ where: { appliedAt: { gte: since } } }),
  ]);
  return {
    users: { total: users, byRole: Object.fromEntries(byRole.map((r) => [r.role, (r._count as { _all: number })._all])) },
    companies: { total: companies, waitingApproval: pendingCompanies },
    jobs: { total: jobs, open: openJobs },
    applications: { total: applications, last7Days: newApps, byStatus: Object.fromEntries(byStatus.map((r) => [r.status, (r._count as { _all: number })._all])) },
  };
}

export async function listCompanies(approved?: boolean) {
  return prisma.company.findMany({
    where: approved == null ? {} : { approved }, orderBy: { createdAt: "desc" },
    select: { id: true, name: true, city: true, website: true, approved: true, createdAt: true, owner: { select: { id: true, name: true, email: true } }, _count: { select: { jobs: true } } },
  });
}

export async function setCompanyApproved(id: string, approved: boolean) {
  const c = await prisma.company.findUnique({ where: { id } });
  if (!c) throw notFound("Company");
  return prisma.company.update({ where: { id }, data: { approved }, select: { id: true, name: true, approved: true } });
}

/** Blocking ends every session of that user at once. Admins cannot be blocked here. */
export async function setUserBlocked(id: string, blocked: boolean, actingAdminId: string) {
  const u = await prisma.user.findUnique({ where: { id } });
  if (!u) throw notFound("User");
  if (u.role === "ADMIN" || id === actingAdminId) throw badRequest("Admin accounts cannot be blocked");
  const [user] = await prisma.$transaction([
    prisma.user.update({ where: { id }, data: { blocked }, select: { id: true, name: true, email: true, blocked: true } }),
    ...(blocked ? [prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } })] : []),
  ]);
  return user;
}
