/**
 * Creates the first admin, plus optional demo data (npm run seed -- --demo).
 * Safe to run again: existing rows are left as they are.
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "./lib/prisma";

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password || password.length < 8) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD (8+ characters) in .env");

  const admin = await prisma.user.upsert({
    where: { email }, update: {},
    create: { email, name: "Admin", role: "ADMIN", passwordHash: await bcrypt.hash(password, 10) },
  });
  console.log(`Admin ready: ${admin.email}`);

  if (!process.argv.includes("--demo")) return;
  const hash = await bcrypt.hash("Demo12345", 10);
  const employer = await prisma.user.upsert({
    where: { email: "hr@demo-tech.in" }, update: {},
    create: { email: "hr@demo-tech.in", name: "Priya HR", role: "EMPLOYER", passwordHash: hash,
      company: { create: { name: "Demo Tech Pvt Ltd", city: "Pune", website: "https://example.com", approved: true } } },
    include: { company: true },
  });
  await prisma.user.upsert({ where: { email: "seeker@demo.in" }, update: {}, create: { email: "seeker@demo.in", name: "Rohan Patil", role: "SEEKER", passwordHash: hash } });
  const companyId = employer.company!.id;
  if ((await prisma.job.count({ where: { companyId } })) === 0) {
    await prisma.job.createMany({ data: [
      { companyId, title: "React Developer", city: "Pune", type: "FULL_TIME", salaryMin: 400000, salaryMax: 700000, skills: ["React", "TypeScript", "REST"], description: "Build fast, accessible web apps with React and TypeScript. 1-3 years of experience." },
      { companyId, title: "Node.js Backend Developer", city: "Mumbai", type: "FULL_TIME", salaryMin: 500000, salaryMax: 900000, skills: ["Node.js", "Express", "PostgreSQL"], description: "Design and build REST APIs with Node.js, Express and PostgreSQL. Write tests." },
      { companyId, title: "Web Development Intern", city: "Solapur", type: "INTERNSHIP", salaryMin: 120000, salaryMax: 180000, skills: ["HTML", "CSS", "JavaScript"], description: "Six-month internship building landing pages and small features with a mentor." },
    ] });
  }
  console.log("Demo data ready. Logins (password Demo12345): hr@demo-tech.in (employer), seeker@demo.in (seeker)");
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
