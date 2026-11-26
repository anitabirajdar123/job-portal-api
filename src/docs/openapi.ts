/** OpenAPI 3 description of the API. Served as interactive docs at /api/docs. */
const bearer = [{ bearerAuth: [] }];
const id = { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } };
const err = (d: string) => ({ description: d, content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } });
const json = (ref: string) => ({ "application/json": { schema: { $ref: `#/components/schemas/${ref}` } } });
const ok = (d: string, ref?: string) => ({ description: d, ...(ref ? { content: json(ref) } : {}) });

export const openapi = {
  openapi: "3.0.3",
  info: {
    title: "Job Portal API",
    version: "1.0.0",
    description:
      "REST API for a job portal with three roles.\n\n" +
      "**Try it:** 1) `POST /api/auth/login` (demo: `seeker@demo.in` / `Demo12345`), 2) copy `accessToken`, " +
      "3) click **Authorize** and paste it. Employers: `hr@demo-tech.in` / `Demo12345`.\n\n" +
      "Errors always look like `{ \"error\": { \"code\", \"message\", \"details\" } }`.",
  },
  servers: [{ url: "/" }],
  tags: [{ name: "Auth" }, { name: "Jobs" }, { name: "Applications" }, { name: "Admin" }],
  components: {
    securitySchemes: { bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" } },
    schemas: {
      Error: { type: "object", properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" }, details: {} } } } },
      User: { type: "object", properties: { id: { type: "string" }, name: { type: "string" }, email: { type: "string" }, role: { type: "string", enum: ["SEEKER", "EMPLOYER", "ADMIN"] } } },
      Tokens: { type: "object", properties: { accessToken: { type: "string" }, refreshToken: { type: "string" }, tokenType: { type: "string", example: "Bearer" } } },
      AuthResult: { allOf: [{ $ref: "#/components/schemas/Tokens" }, { type: "object", properties: { user: { $ref: "#/components/schemas/User" } } }] },
      JobInput: {
        type: "object", required: ["title", "description", "city"],
        properties: {
          title: { type: "string", example: "React Developer" },
          description: { type: "string", example: "Build web apps with React and TypeScript. 1-3 years experience." },
          skills: { type: "array", items: { type: "string" }, example: ["React", "TypeScript"] },
          city: { type: "string", example: "Pune" },
          type: { type: "string", enum: ["FULL_TIME", "PART_TIME", "INTERNSHIP", "CONTRACT"] },
          salaryMin: { type: "integer", example: 400000 }, salaryMax: { type: "integer", example: 700000 },
        },
      },
      Job: { allOf: [{ $ref: "#/components/schemas/JobInput" }, { type: "object", properties: {
        id: { type: "string" }, status: { type: "string", enum: ["OPEN", "CLOSED"] }, createdAt: { type: "string", format: "date-time" },
        company: { type: "object", properties: { id: { type: "string" }, name: { type: "string" }, city: { type: "string" } } } } }] },
      JobPage: { type: "object", properties: { data: { type: "array", items: { $ref: "#/components/schemas/Job" } },
        meta: { type: "object", properties: { page: { type: "integer" }, limit: { type: "integer" }, total: { type: "integer" }, totalPages: { type: "integer" } } } } },
      Application: { type: "object", properties: { id: { type: "string" }, status: { type: "string", enum: ["APPLIED", "SHORTLISTED", "REJECTED", "HIRED"] }, coverNote: { type: "string" }, appliedAt: { type: "string", format: "date-time" } } },
    },
  },
  paths: {
    "/api/auth/register": { post: { tags: ["Auth"], summary: "Create an account (seeker or employer)",
      requestBody: { required: true, content: { "application/json": { schema: { oneOf: [
        { type: "object", required: ["role", "name", "email", "password"], properties: { role: { type: "string", enum: ["SEEKER"] }, name: { type: "string" }, email: { type: "string" }, password: { type: "string", example: "Secret123" } } },
        { type: "object", required: ["role", "name", "email", "password", "company"], properties: { role: { type: "string", enum: ["EMPLOYER"] }, name: { type: "string" }, email: { type: "string" }, password: { type: "string" },
          company: { type: "object", required: ["name", "city"], properties: { name: { type: "string" }, city: { type: "string" }, website: { type: "string" } } } } },
      ] } } } },
      responses: { 201: ok("Created", "AuthResult"), 400: err("Invalid fields"), 409: err("Email already used") } } },
    "/api/auth/login": { post: { tags: ["Auth"], summary: "Log in",
      requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { email: { type: "string", example: "seeker@demo.in" }, password: { type: "string", example: "Demo12345" } } } } } },
      responses: { 200: ok("Logged in", "AuthResult"), 401: err("Wrong email or password") } } },
    "/api/auth/refresh": { post: { tags: ["Auth"], summary: "Swap a refresh token for new tokens (old one stops working)",
      requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { refreshToken: { type: "string" } } } } } },
      responses: { 200: ok("New tokens", "Tokens"), 401: err("Invalid, expired or reused token") } } },
    "/api/auth/logout": { post: { tags: ["Auth"], summary: "Log out (retire the refresh token)",
      requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { refreshToken: { type: "string" } } } } } },
      responses: { 204: ok("Logged out") } } },
    "/api/auth/me": { get: { tags: ["Auth"], summary: "Who am I", security: bearer, responses: { 200: ok("Current user", "User"), 401: err("Not logged in") } } },

    "/api/jobs": {
      get: { tags: ["Jobs"], summary: "Search open jobs",
        parameters: [
          { name: "search", in: "query", schema: { type: "string" }, description: "Words in title, description or a skill" },
          { name: "city", in: "query", schema: { type: "string" } },
          { name: "type", in: "query", schema: { type: "string", enum: ["FULL_TIME", "PART_TIME", "INTERNSHIP", "CONTRACT"] } },
          { name: "skills", in: "query", schema: { type: "string" }, description: "Comma separated, e.g. React,Node.js" },
          { name: "minSalary", in: "query", schema: { type: "integer" } },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 10, maximum: 50 } },
          { name: "sort", in: "query", schema: { type: "string", enum: ["createdAt", "-createdAt", "salaryMax", "-salaryMax"], default: "-createdAt" } },
        ],
        responses: { 200: ok("A page of jobs", "JobPage"), 400: err("Invalid filters") } },
      post: { tags: ["Jobs"], summary: "Post a job (employer, approved company)", security: bearer,
        requestBody: { required: true, content: json("JobInput") },
        responses: { 201: ok("Created", "Job"), 403: err("Not an employer, or company not approved") } },
    },
    "/api/jobs/mine": { get: { tags: ["Jobs"], summary: "My company's jobs with application counts", security: bearer, responses: { 200: ok("Jobs") } } },
    "/api/jobs/{id}": {
      get: { tags: ["Jobs"], summary: "One job", parameters: [id], responses: { 200: ok("Job", "Job"), 404: err("Not found") } },
      patch: { tags: ["Jobs"], summary: "Edit a job (owner or admin)", security: bearer, parameters: [id], requestBody: { content: json("JobInput") },
        responses: { 200: ok("Updated", "Job"), 403: err("Another company's job") } },
      delete: { tags: ["Jobs"], summary: "Close a job (kept, not deleted)", security: bearer, parameters: [id], responses: { 200: ok("Closed", "Job") } },
    },
    "/api/jobs/{id}/apply": { post: { tags: ["Applications"], summary: "Apply with a PDF resume (seeker)", security: bearer, parameters: [id],
      requestBody: { required: true, content: { "multipart/form-data": { schema: { type: "object", required: ["resume"], properties: { resume: { type: "string", format: "binary" }, coverNote: { type: "string" } } } } } },
      responses: { 201: ok("Applied", "Application"), 400: err("Not a PDF, too big, or job closed"), 409: err("Already applied") } } },
    "/api/jobs/{id}/applications": { get: { tags: ["Applications"], summary: "Applicants for my job (employer)", security: bearer,
      parameters: [id, { name: "status", in: "query", schema: { type: "string", enum: ["APPLIED", "SHORTLISTED", "REJECTED", "HIRED"] } }, { name: "page", in: "query", schema: { type: "integer" } }],
      responses: { 200: ok("Applicants") } } },
    "/api/applications/me": { get: { tags: ["Applications"], summary: "My applications (seeker)", security: bearer, responses: { 200: ok("Applications") } } },
    "/api/applications/{id}": {
      patch: { tags: ["Applications"], summary: "Shortlist / reject / hire (employer)", security: bearer, parameters: [id],
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { status: { type: "string", enum: ["SHORTLISTED", "REJECTED", "HIRED"] } } } } } },
        responses: { 200: ok("Updated"), 400: err("Not an allowed move, e.g. HIRED to APPLIED") } },
      delete: { tags: ["Applications"], summary: "Withdraw (seeker, before the employer acts)", security: bearer, parameters: [id], responses: { 204: ok("Withdrawn") } },
    },
    "/api/applications/{id}/resume": { get: { tags: ["Applications"], summary: "Download the resume PDF", security: bearer, parameters: [id], responses: { 200: { description: "PDF file" }, 404: err("Not yours") } } },

    "/api/admin/stats": { get: { tags: ["Admin"], summary: "Numbers for the dashboard", security: bearer, responses: { 200: ok("Stats") } } },
    "/api/admin/companies": { get: { tags: ["Admin"], summary: "Companies (filter ?approved=false)", security: bearer,
      parameters: [{ name: "approved", in: "query", schema: { type: "string", enum: ["true", "false"] } }], responses: { 200: ok("Companies") } } },
    "/api/admin/companies/{id}": { patch: { tags: ["Admin"], summary: "Approve or un-approve a company", security: bearer, parameters: [id],
      requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { approved: { type: "boolean" } } } } } }, responses: { 200: ok("Updated") } } },
    "/api/admin/users/{id}": { patch: { tags: ["Admin"], summary: "Block or unblock a user (ends their sessions)", security: bearer, parameters: [id],
      requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { blocked: { type: "boolean" } } } } } }, responses: { 200: ok("Updated") } } },
  },
};
