import fs from "node:fs";
import { api, auth, makeAdmin, PDF, postJob, prisma, registerEmployer, registerSeeker, resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

async function setup() {
  const employer = await registerEmployer();
  const seeker = await registerSeeker();
  const job = await postJob(employer.token);
  return { employer, seeker, job };
}
const applyTo = (jobId: string, token: string, file: Buffer = PDF, name = "cv.pdf", type = "application/pdf") =>
  api().post(`/api/jobs/${jobId}/apply`).set(auth(token)).field("coverNote", "I would love to join").attach("resume", file, { filename: name, contentType: type });

describe("applying", () => {
  it("a seeker applies with a PDF", async () => {
    const { seeker, job } = await setup();
    const res = await applyTo(job.id, seeker.token);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ jobId: job.id, status: "APPLIED", coverNote: "I would love to join" });
    const row = await prisma.application.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(fs.existsSync(row.resumePath)).toBe(true);
    expect(row.resumePath).not.toMatch(/cv\.pdf/); // stored under a random name
  });

  it("cannot apply twice to the same job (409) and the second file is not kept", async () => {
    const { seeker, job } = await setup();
    await applyTo(job.id, seeker.token);
    const before = fs.readdirSync(".uploads-test").length;
    const res = await applyTo(job.id, seeker.token);
    expect(res.status).toBe(409);
    await new Promise((r) => setTimeout(r, 50));
    expect(fs.readdirSync(".uploads-test").length).toBe(before);
  });

  it("refuses a non-PDF file", async () => {
    const { seeker, job } = await setup();
    const res = await applyTo(job.id, seeker.token, Buffer.from("hello"), "cv.txt", "text/plain");
    expect(res.status).toBe(400);
  });

  it("refuses a file that only pretends to be a PDF", async () => {
    const { seeker, job } = await setup();
    const res = await applyTo(job.id, seeker.token, Buffer.from("MZ this is an exe"), "cv.pdf", "application/pdf");
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/real PDF/);
  });

  it("refuses a file over 2 MB", async () => {
    const { seeker, job } = await setup();
    const big = Buffer.concat([PDF, Buffer.alloc(2 * 1024 * 1024 + 10, 32)]);
    const res = await applyTo(job.id, seeker.token, big);
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/2 MB/);
  });

  it("needs a resume", async () => {
    const { seeker, job } = await setup();
    const res = await api().post(`/api/jobs/${job.id}/apply`).set(auth(seeker.token)).field("coverNote", "hi");
    expect(res.status).toBe(400);
  });

  it("cannot apply to a closed job", async () => {
    const { employer, seeker, job } = await setup();
    await api().delete(`/api/jobs/${job.id}`).set(auth(employer.token));
    expect((await applyTo(job.id, seeker.token)).status).toBe(400);
  });

  it("an employer cannot apply", async () => {
    const { employer, job } = await setup();
    expect((await applyTo(job.id, employer.token)).status).toBe(403);
  });

  it("the seeker sees their applications", async () => {
    const { seeker, job } = await setup();
    await applyTo(job.id, seeker.token);
    const res = await api().get("/api/applications/me").set(auth(seeker.token));
    expect(res.body).toHaveLength(1);
    expect(res.body[0].job).toMatchObject({ title: "React Developer", company: { name: "Acme Pvt Ltd" } });
  });
});

describe("employer reviews applicants", () => {
  it("sees applicants of their own job, filtered by status", async () => {
    const { employer, seeker, job } = await setup();
    await applyTo(job.id, seeker.token);
    const res = await api().get(`/api/jobs/${job.id}/applications`).set(auth(employer.token));
    expect(res.status).toBe(200);
    expect(res.body.data[0].seeker).toMatchObject({ name: "Seema Seeker", email: "seeker@test.in" });
    expect((await api().get(`/api/jobs/${job.id}/applications?status=HIRED`).set(auth(employer.token))).body.meta.total).toBe(0);
  });

  it("another company cannot see the applicants", async () => {
    const { seeker, job } = await setup();
    await applyTo(job.id, seeker.token);
    const rival = await registerEmployer("rival@co.in", true, "Rival Co");
    expect((await api().get(`/api/jobs/${job.id}/applications`).set(auth(rival.token))).status).toBe(403);
  });

  it("follows the allowed moves: APPLIED → SHORTLISTED → HIRED, and nothing after", async () => {
    const { employer, seeker, job } = await setup();
    const app = (await applyTo(job.id, seeker.token)).body;
    const move = (status: string) => api().patch(`/api/applications/${app.id}`).set(auth(employer.token)).send({ status });
    expect((await move("HIRED")).status).toBe(400); // must be shortlisted first
    expect((await move("SHORTLISTED")).body.status).toBe("SHORTLISTED");
    expect((await move("HIRED")).body.status).toBe("HIRED");
    expect((await move("REJECTED")).status).toBe(400); // hired is final
  });

  it("another company cannot change the status", async () => {
    const { seeker, job } = await setup();
    const app = (await applyTo(job.id, seeker.token)).body;
    const rival = await registerEmployer("rival@co.in", true, "Rival Co");
    expect((await api().patch(`/api/applications/${app.id}`).set(auth(rival.token)).send({ status: "REJECTED" })).status).toBe(403);
  });
});

describe("resume download and withdraw", () => {
  it("the seeker, the job's employer and an admin can download; others get 404", async () => {
    const { employer, seeker, job } = await setup();
    const app = (await applyTo(job.id, seeker.token)).body;
    const admin = await makeAdmin();
    const stranger = await registerSeeker("other@test.in", "Other");
    for (const t of [seeker.token, employer.token, admin.token]) {
      const res = await api().get(`/api/applications/${app.id}/resume`).set(auth(t));
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toMatch(/pdf/);
    }
    expect((await api().get(`/api/applications/${app.id}/resume`).set(auth(stranger.token))).status).toBe(404);
  });

  it("a seeker can withdraw before the employer acts, not after", async () => {
    const { employer, seeker, job } = await setup();
    const a1 = (await applyTo(job.id, seeker.token)).body;
    expect((await api().delete(`/api/applications/${a1.id}`).set(auth(seeker.token))).status).toBe(204);
    const a2 = (await applyTo(job.id, seeker.token)).body; // can apply again after withdrawing
    await api().patch(`/api/applications/${a2.id}`).set(auth(employer.token)).send({ status: "SHORTLISTED" });
    expect((await api().delete(`/api/applications/${a2.id}`).set(auth(seeker.token))).status).toBe(400);
  });
});
