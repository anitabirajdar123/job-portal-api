import { api, auth, makeAdmin, PDF, postJob, prisma, registerEmployer, registerSeeker, resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

describe("admin", () => {
  it("only admins reach /api/admin", async () => {
    const seeker = await registerSeeker();
    const employer = await registerEmployer();
    expect((await api().get("/api/admin/stats")).status).toBe(401);
    expect((await api().get("/api/admin/stats").set(auth(seeker.token))).status).toBe(403);
    expect((await api().get("/api/admin/stats").set(auth(employer.token))).status).toBe(403);
  });

  it("stats count users, jobs and applications", async () => {
    const admin = await makeAdmin();
    const employer = await registerEmployer();
    const seeker = await registerSeeker();
    const job = await postJob(employer.token);
    await api().post(`/api/jobs/${job.id}/apply`).set(auth(seeker.token)).attach("resume", PDF, { filename: "cv.pdf", contentType: "application/pdf" });
    const res = await api().get("/api/admin/stats").set(auth(admin.token));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      users: { total: 3, byRole: { ADMIN: 1, EMPLOYER: 1, SEEKER: 1 } },
      jobs: { total: 1, open: 1 },
      applications: { total: 1, last7Days: 1, byStatus: { APPLIED: 1 } },
    });
  });

  it("approves a waiting company, which can then post", async () => {
    const admin = await makeAdmin();
    const employer = await registerEmployer("wait@co.in", false, "Waiting Co");
    const list = await api().get("/api/admin/companies?approved=false").set(auth(admin.token));
    expect(list.body).toHaveLength(1);
    const ok = await api().patch(`/api/admin/companies/${list.body[0].id}`).set(auth(admin.token)).send({ approved: true });
    expect(ok.body.approved).toBe(true);
    expect((await api().post("/api/jobs").set(auth(employer.token)).send({ title: "First job", description: "A real description that is long enough.", city: "Pune" })).status).toBe(201);
  });

  it("cannot block an admin", async () => {
    const admin = await makeAdmin();
    expect((await api().patch(`/api/admin/users/${admin.user.id}`).set(auth(admin.token)).send({ blocked: true })).status).toBe(400);
  });
});

describe("security basics", () => {
  it("sends safe headers and hides Express", async () => {
    const res = await api().get("/health");
    expect(res.status).toBe(200);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  it("unknown routes give a JSON 404", async () => {
    const res = await api().get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it("broken JSON gives a 400, not a crash", async () => {
    const res = await api().post("/api/auth/login").set("Content-Type", "application/json").send("{ bad json");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_JSON");
  });

  it("a forged token signed with another secret is refused", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const jwt = require("jsonwebtoken");
    const forged = jwt.sign({ role: "ADMIN" }, "some-other-secret-that-is-also-long-0000", { subject: "x" });
    expect((await api().get("/api/admin/stats").set(auth(forged))).status).toBe(401);
  });

  it("the Swagger docs and the OpenAPI file are served", async () => {
    expect((await api().get("/api/openapi.json")).body.info.title).toBe("Job Portal API");
    expect((await api().get("/api/docs/")).status).toBe(200);
  });
});
