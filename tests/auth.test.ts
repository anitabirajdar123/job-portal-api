import { api, auth, makeAdmin, PASSWORD, prisma, registerEmployer, registerSeeker, resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

describe("POST /api/auth/register", () => {
  it("creates a seeker and returns tokens, never the password", async () => {
    const res = await api().post("/api/auth/register").send({ role: "SEEKER", name: "Asha", email: "ASHA@Test.in ", password: PASSWORD });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ name: "Asha", email: "asha@test.in", role: "SEEKER" });
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.refreshToken).toEqual(expect.any(String));
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|Secret123/);
  });

  it("stores the password only as a bcrypt hash", async () => {
    await registerSeeker("hash@test.in");
    const u = await prisma.user.findUniqueOrThrow({ where: { email: "hash@test.in" } });
    expect(u.passwordHash).not.toBe(PASSWORD);
    expect(u.passwordHash).toMatch(/^\$2[aby]\$/);
  });

  it("creates an employer with an unapproved company", async () => {
    const { user } = await registerEmployer("boss@test.in", false);
    const c = await prisma.company.findUniqueOrThrow({ where: { ownerId: user.id } });
    expect(c.approved).toBe(false);
  });

  it("refuses an employer without company details", async () => {
    const res = await api().post("/api/auth/register").send({ role: "EMPLOYER", name: "No Co", email: "noco@test.in", password: PASSWORD });
    expect(res.status).toBe(400);
  });

  it("does not allow signing up as ADMIN", async () => {
    const res = await api().post("/api/auth/register").send({ role: "ADMIN", name: "Hacker", email: "h@test.in", password: PASSWORD });
    expect(res.status).toBe(400);
    expect(await prisma.user.count()).toBe(0);
  });

  it.each([
    ["short", "Ab1"], ["no number", "abcdefgh"], ["no letter", "12345678"],
  ])("rejects a weak password (%s) with field details", async (_n, password) => {
    const res = await api().post("/api/auth/register").send({ role: "SEEKER", name: "Weak", email: "w@test.in", password });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].field).toBe("password");
  });

  it("returns 409 for an email already used", async () => {
    await registerSeeker("dup@test.in");
    const res = await api().post("/api/auth/register").send({ role: "SEEKER", name: "Dup", email: "dup@test.in", password: PASSWORD });
    expect(res.status).toBe(409);
  });
});

describe("POST /api/auth/login", () => {
  it("logs in with the right password", async () => {
    await registerSeeker("log@test.in");
    const res = await api().post("/api/auth/login").send({ email: "log@test.in", password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe("log@test.in");
  });

  it("gives the same message for a wrong password and an unknown email", async () => {
    await registerSeeker("log@test.in");
    const a = await api().post("/api/auth/login").send({ email: "log@test.in", password: "Wrong1234" });
    const b = await api().post("/api/auth/login").send({ email: "nobody@test.in", password: "Wrong1234" });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.error.message).toBe(b.body.error.message);
  });
});

describe("GET /api/auth/me", () => {
  it("returns the current user with company for employers", async () => {
    const { token } = await registerEmployer();
    const res = await api().get("/api/auth/me").set(auth(token));
    expect(res.status).toBe(200);
    expect(res.body.company).toMatchObject({ name: "Acme Pvt Ltd", approved: true });
  });

  it.each([
    ["no header", {}],
    ["not Bearer", { Authorization: "Basic abc" }],
    ["garbage token", { Authorization: "Bearer not.a.jwt" }],
  ])("401 with %s", async (_n, headers) => {
    const res = await api().get("/api/auth/me").set(headers as Record<string, string>);
    expect(res.status).toBe(401);
  });
});

describe("refresh tokens", () => {
  it("rotates: a refresh gives new tokens and the old refresh token stops working", async () => {
    const { refreshToken } = await registerSeeker();
    const first = await api().post("/api/auth/refresh").send({ refreshToken });
    expect(first.status).toBe(200);
    expect(first.body.refreshToken).not.toBe(refreshToken);
    const again = await api().post("/api/auth/refresh").send({ refreshToken });
    expect(again.status).toBe(401);
  });

  it("reusing an old token logs out every session (theft protection)", async () => {
    const { refreshToken } = await registerSeeker();
    const first = await api().post("/api/auth/refresh").send({ refreshToken });
    await api().post("/api/auth/refresh").send({ refreshToken }); // replay of the stolen, already-used token
    const stillValid = await api().post("/api/auth/refresh").send({ refreshToken: first.body.refreshToken });
    expect(stillValid.status).toBe(401);
  });

  it("keeps only a hash of the token in the database", async () => {
    const { refreshToken } = await registerSeeker();
    const rows = await prisma.refreshToken.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).not.toBe(refreshToken);
  });

  it("logout retires the refresh token", async () => {
    const { refreshToken } = await registerSeeker();
    expect((await api().post("/api/auth/logout").send({ refreshToken })).status).toBe(204);
    expect((await api().post("/api/auth/refresh").send({ refreshToken })).status).toBe(401);
  });
});

describe("blocked accounts", () => {
  it("cannot log in or use an existing token", async () => {
    const seeker = await registerSeeker();
    const admin = await makeAdmin();
    await api().patch(`/api/admin/users/${seeker.user.id}`).set(auth(admin.token)).send({ blocked: true });
    expect((await api().get("/api/auth/me").set(auth(seeker.token))).status).toBe(403);
    expect((await api().post("/api/auth/login").send({ email: "seeker@test.in", password: PASSWORD })).status).toBe(403);
    expect((await api().post("/api/auth/refresh").send({ refreshToken: seeker.refreshToken })).status).toBe(401);
  });
});
