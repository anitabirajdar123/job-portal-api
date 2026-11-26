import request from "supertest";
import bcrypt from "bcryptjs";
import { createApp } from "../src/app";
import { prisma } from "../src/lib/prisma";

export const app = createApp();
export const api = () => request(app);
export { prisma };

/** Empty every table between test files, so tests never depend on each other. */
export async function resetDb() {
  await prisma.$executeRawUnsafe('TRUNCATE "Application", "Job", "Company", "RefreshToken", "User" RESTART IDENTITY CASCADE');
}

export const PASSWORD = "Secret123";
export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

export async function registerSeeker(email = "seeker@test.in", name = "Seema Seeker") {
  const res = await api().post("/api/auth/register").send({ role: "SEEKER", name, email, password: PASSWORD });
  return { token: res.body.accessToken as string, refreshToken: res.body.refreshToken as string, user: res.body.user };
}

export async function registerEmployer(email = "hr@acme.in", approved = true, company = "Acme Pvt Ltd") {
  const res = await api().post("/api/auth/register").send({
    role: "EMPLOYER", name: "Harsh HR", email, password: PASSWORD, company: { name: company, city: "Pune" },
  });
  if (approved) await prisma.company.update({ where: { ownerId: res.body.user.id }, data: { approved: true } });
  return { token: res.body.accessToken as string, user: res.body.user };
}

export async function makeAdmin(email = "admin@test.in") {
  await prisma.user.create({ data: { email, name: "Admin", role: "ADMIN", passwordHash: await bcrypt.hash(PASSWORD, 4) } });
  const res = await api().post("/api/auth/login").send({ email, password: PASSWORD });
  return { token: res.body.accessToken as string, user: res.body.user };
}

export const sampleJob = (over: Record<string, unknown> = {}) => ({
  title: "React Developer", description: "Build web apps with React and TypeScript for our customers.",
  skills: ["React", "TypeScript"], city: "Pune", type: "FULL_TIME", salaryMin: 400000, salaryMax: 700000, ...over,
});

export async function postJob(token: string, over: Record<string, unknown> = {}) {
  const res = await api().post("/api/jobs").set(auth(token)).send(sampleJob(over));
  if (res.status !== 201) throw new Error(`postJob failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}

/** The smallest file that starts like a real PDF. */
export const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
