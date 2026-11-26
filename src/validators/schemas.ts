import { z } from "zod";

const password = z.string().min(8, "At least 8 characters").max(72)
  .regex(/[A-Za-z]/, "Needs at least one letter").regex(/[0-9]/, "Needs at least one number");
const email = z.string().trim().toLowerCase().email("Enter a valid email");

export const idParam = z.object({ id: z.string().uuid("Not a valid id") });

export const registerBody = z.discriminatedUnion("role", [
  z.object({ role: z.literal("SEEKER"), name: z.string().trim().min(2).max(80), email, password }),
  z.object({
    role: z.literal("EMPLOYER"), name: z.string().trim().min(2).max(80), email, password,
    company: z.object({
      name: z.string().trim().min(2).max(120),
      city: z.string().trim().min(2).max(60),
      website: z.string().trim().url().max(200).optional(),
    }),
  }),
]);

export const loginBody = z.object({ email, password: z.string().min(1).max(72) });
export const refreshBody = z.object({ refreshToken: z.string().min(20).max(200) });

const jobType = z.enum(["FULL_TIME", "PART_TIME", "INTERNSHIP", "CONTRACT"]);

const jobFields = {
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(20).max(5000),
  skills: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  city: z.string().trim().min(2).max(60),
  type: jobType.default("FULL_TIME"),
  salaryMin: z.number().int().min(0).max(100_000_000).optional(),
  salaryMax: z.number().int().min(0).max(100_000_000).optional(),
};
const salaryOrder = (j: { salaryMin?: number; salaryMax?: number }) =>
  j.salaryMin == null || j.salaryMax == null || j.salaryMin <= j.salaryMax;

export const createJobBody = z.object(jobFields).refine(salaryOrder, { message: "salaryMin cannot be more than salaryMax", path: ["salaryMin"] });
export const updateJobBody = z.object({
  title: jobFields.title, description: jobFields.description, skills: jobFields.skills.removeDefault(), city: jobFields.city,
  type: jobType, salaryMin: jobFields.salaryMin, salaryMax: jobFields.salaryMax, status: z.enum(["OPEN", "CLOSED"]),
}).partial().refine((b) => Object.keys(b).length > 0, { message: "Send at least one field to change" })
  .refine(salaryOrder, { message: "salaryMin cannot be more than salaryMax", path: ["salaryMin"] });

export const listJobsQuery = z.object({
  search: z.string().trim().max(100).optional(),
  city: z.string().trim().max(60).optional(),
  type: jobType.optional(),
  skills: z.string().max(200).optional().transform((s) => s ? s.split(",").map((x) => x.trim()).filter(Boolean) : undefined),
  minSalary: z.coerce.number().int().min(0).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  sort: z.enum(["createdAt", "-createdAt", "salaryMax", "-salaryMax"]).default("-createdAt"),
});

export const applyBody = z.object({ coverNote: z.string().trim().max(1000).optional() });
export const applicationStatusBody = z.object({ status: z.enum(["SHORTLISTED", "REJECTED", "HIRED"]) });
export const listApplicantsQuery = z.object({
  status: z.enum(["APPLIED", "SHORTLISTED", "REJECTED", "HIRED"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const companiesQuery = z.object({ approved: z.enum(["true", "false"]).optional().transform((v) => v == null ? undefined : v === "true") });
export const approveBody = z.object({ approved: z.boolean() });
export const blockBody = z.object({ blocked: z.boolean() });

export type ListJobsQuery = z.infer<typeof listJobsQuery>;
