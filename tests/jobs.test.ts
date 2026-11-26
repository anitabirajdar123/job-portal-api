import { api, auth, makeAdmin, postJob, prisma, registerEmployer, registerSeeker, resetDb, sampleJob } from "./helpers";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

describe("posting jobs", () => {
  it("an approved employer can post", async () => {
    const { token } = await registerEmployer();
    const res = await api().post("/api/jobs").set(auth(token)).send(sampleJob());
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ title: "React Developer", status: "OPEN", company: { name: "Acme Pvt Ltd" } });
  });

  it("an employer waiting for approval cannot post", async () => {
    const { token } = await registerEmployer("new@co.in", false);
    const res = await api().post("/api/jobs").set(auth(token)).send(sampleJob());
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/approval/);
  });

  it("a seeker cannot post", async () => {
    const { token } = await registerSeeker();
    expect((await api().post("/api/jobs").set(auth(token)).send(sampleJob())).status).toBe(403);
  });

  it("a guest cannot post", async () => {
    expect((await api().post("/api/jobs").send(sampleJob())).status).toBe(401);
  });

  it("rejects salaryMin above salaryMax", async () => {
    const { token } = await registerEmployer();
    const res = await api().post("/api/jobs").set(auth(token)).send(sampleJob({ salaryMin: 900000, salaryMax: 100000 }));
    expect(res.status).toBe(400);
  });

  it("rejects missing fields with a list of what is wrong", async () => {
    const { token } = await registerEmployer();
    const res = await api().post("/api/jobs").set(auth(token)).send({ title: "x" });
    expect(res.status).toBe(400);
    const fields = res.body.error.details.map((d: { field: string }) => d.field);
    expect(fields).toEqual(expect.arrayContaining(["title", "description", "city"]));
  });
});

describe("GET /api/jobs (search)", () => {
  beforeEach(async () => {
    const { token } = await registerEmployer();
    await postJob(token, { title: "React Developer", city: "Pune", skills: ["React"], salaryMin: 300000, salaryMax: 500000 });
    await postJob(token, { title: "Node.js Developer", description: "Design REST APIs with Express and PostgreSQL, and write tests.", city: "Mumbai", skills: ["Node.js", "PostgreSQL"], salaryMin: 600000, salaryMax: 900000 });
    await postJob(token, { title: "Web Intern", description: "Six-month internship building landing pages with HTML and CSS.", city: "Solapur", type: "INTERNSHIP", skills: ["HTML"], salaryMin: 100000, salaryMax: 150000 });
    const closed = await postJob(token, { title: "Old React Role", city: "Pune" });
    await api().delete(`/api/jobs/${closed.id}`).set(auth(token));
    // A job from an unapproved company must never show up.
    const other = await registerEmployer("pending@co.in", true, "Pending Co");
    await postJob(other.token, { title: "Hidden React Job" });
    await prisma.company.update({ where: { ownerId: other.user.id }, data: { approved: false } });
  });

  it("lists only open jobs from approved companies, newest first", async () => {
    const res = await api().get("/api/jobs");
    expect(res.status).toBe(200);
    expect(res.body.data.map((j: { title: string }) => j.title)).toEqual(["Web Intern", "Node.js Developer", "React Developer"]);
    expect(res.body.meta).toEqual({ page: 1, limit: 10, total: 3, totalPages: 1 });
  });

  it("searches title, description and skills, ignoring case", async () => {
    const res = await api().get("/api/jobs?search=react");
    expect(res.body.data.map((j: { title: string }) => j.title)).toEqual(["React Developer"]);
  });

  it("filters by city, type, skill and minimum salary", async () => {
    expect((await api().get("/api/jobs?city=mumbai")).body.meta.total).toBe(1);
    expect((await api().get("/api/jobs?type=INTERNSHIP")).body.data[0].title).toBe("Web Intern");
    expect((await api().get("/api/jobs?skills=PostgreSQL,HTML")).body.meta.total).toBe(2);
    expect((await api().get("/api/jobs?minSalary=550000")).body.data.map((j: { title: string }) => j.title)).toEqual(["Node.js Developer"]);
  });

  it("paginates and sorts", async () => {
    const p1 = await api().get("/api/jobs?limit=2&page=1&sort=-salaryMax");
    const p2 = await api().get("/api/jobs?limit=2&page=2&sort=-salaryMax");
    expect(p1.body.data.map((j: { title: string }) => j.title)).toEqual(["Node.js Developer", "React Developer"]);
    expect(p2.body.data.map((j: { title: string }) => j.title)).toEqual(["Web Intern"]);
    expect(p1.body.meta.totalPages).toBe(2);
  });

  it("rejects bad query values", async () => {
    expect((await api().get("/api/jobs?limit=500")).status).toBe(400);
    expect((await api().get("/api/jobs?sort=password")).status).toBe(400);
    expect((await api().get("/api/jobs?type=SLAVE")).status).toBe(400);
  });
});

describe("one job, edit, close", () => {
  it("GET by id; 400 for a bad id; 404 for an unknown id", async () => {
    const { token } = await registerEmployer();
    const job = await postJob(token);
    expect((await api().get(`/api/jobs/${job.id}`)).status).toBe(200);
    expect((await api().get("/api/jobs/not-a-uuid")).status).toBe(400);
    expect((await api().get("/api/jobs/00000000-0000-4000-8000-000000000000")).status).toBe(404);
  });

  it("a closed job is hidden from the public but visible to its owner", async () => {
    const { token } = await registerEmployer();
    const job = await postJob(token);
    await api().delete(`/api/jobs/${job.id}`).set(auth(token));
    expect((await api().get(`/api/jobs/${job.id}`)).status).toBe(404);
    const own = await api().get(`/api/jobs/${job.id}`).set(auth(token));
    expect(own.status).toBe(200);
    expect(own.body.status).toBe("CLOSED");
  });

  it("only the owner (or an admin) can edit or close", async () => {
    const owner = await registerEmployer();
    const rival = await registerEmployer("rival@co.in", true, "Rival Co");
    const admin = await makeAdmin();
    const job = await postJob(owner.token);
    expect((await api().patch(`/api/jobs/${job.id}`).set(auth(rival.token)).send({ title: "Hacked title" })).status).toBe(403);
    expect((await api().delete(`/api/jobs/${job.id}`).set(auth(rival.token))).status).toBe(403);
    const edited = await api().patch(`/api/jobs/${job.id}`).set(auth(owner.token)).send({ title: "Senior React Developer" });
    expect(edited.status).toBe(200);
    expect(edited.body.title).toBe("Senior React Developer");
    expect((await api().patch(`/api/jobs/${job.id}`).set(auth(admin.token)).send({ status: "CLOSED" })).body.status).toBe("CLOSED");
  });

  it("an edit cannot make salaryMin above the existing salaryMax", async () => {
    const { token } = await registerEmployer();
    const job = await postJob(token, { salaryMin: 100000, salaryMax: 200000 });
    expect((await api().patch(`/api/jobs/${job.id}`).set(auth(token)).send({ salaryMin: 300000 })).status).toBe(400);
  });

  it("an empty edit is refused", async () => {
    const { token } = await registerEmployer();
    const job = await postJob(token);
    expect((await api().patch(`/api/jobs/${job.id}`).set(auth(token)).send({})).status).toBe(400);
  });

  it("GET /api/jobs/mine lists the employer's jobs with application counts", async () => {
    const { token } = await registerEmployer();
    await postJob(token); await postJob(token, { title: "Second job" });
    const res = await api().get("/api/jobs/mine").set(auth(token));
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].applicationCount).toBe(0);
  });
});
