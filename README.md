# Job Portal REST API

A backend for a job portal (think Naukri) with three roles — **job seekers**, **employers** and **admins** — built with **Node.js, Express, TypeScript, PostgreSQL (Prisma) and JWT**, documented with **Swagger**, and covered by **61 automated tests** that run on every push with **GitHub Actions**.

> **Live docs:** `https://<your-render-app>.onrender.com/api/docs` · **Health:** `/health`

## Features

| Area | What it does |
|---|---|
| **Auth** | Register as seeker or employer, login, JWT access token (15 min) + rotating refresh token (7 days), logout, `/me`. Passwords hashed with bcrypt. |
| **Jobs** | Employers post, edit and close jobs. Public search with text search, city, type, skills, minimum salary, sorting and pagination. |
| **Applications** | Seekers apply with a PDF resume (max 2 MB) and a cover note, see their applications, withdraw before review. Employers see applicants, shortlist, reject, hire, download resumes. |
| **Admin** | Dashboard stats, approve companies before they can post, block users (ends all their sessions). |
| **Docs** | Interactive Swagger UI at `/api/docs`, OpenAPI file at `/api/openapi.json`. |

## Engineering highlights

- **Layered design** — `routes → controllers → services → Prisma`. Business rules live in services, so they are easy to test and reuse.
- **Validation at the edge** — every body, query and URL id is checked with **Zod**; errors list each bad field.
- **One error shape** — `{ "error": { "code", "message", "details" } }` with correct status codes (400, 401, 403, 404, 409, 500). Unknown errors never leak stack traces.
- **Refresh-token rotation with theft detection** — tokens are stored only as SHA-256 hashes; each refresh retires the old token; replaying a retired token logs out every session of that user.
- **Ownership checks** — an employer can only touch their own company's jobs and applicants (403 otherwise); a resume can be downloaded only by its seeker, the hiring employer or an admin (404 to everyone else, so ids cannot be probed).
- **No double applications** — enforced by a database unique constraint on `(jobId, seekerId)`, not just in code, so two requests at the same moment cannot both win.
- **Application status as a state machine** — `APPLIED → SHORTLISTED → HIRED`, `APPLIED/SHORTLISTED → REJECTED`; hired and rejected are final.
- **Safe uploads** — PDF type *and* the `%PDF-` file signature are checked, size limit 2 MB, files saved under random names; a failed apply deletes its file.
- **Security middleware** — Helmet headers, CORS allow-list, rate limits (20 login/register tries per 15 min per IP), 100 kb JSON limit, `x-powered-by` removed, settings validated at start-up.
- **Soft delete** — "deleting" a job closes it, so applications and history stay.
- **Indexes** on the columns the search uses.

## API

| Method | Path | Who |
|---|---|---|
| POST | `/api/auth/register` · `/login` · `/refresh` · `/logout` | anyone |
| GET | `/api/auth/me` | logged in |
| GET | `/api/jobs?search=&city=&type=&skills=&minSalary=&page=&limit=&sort=` | anyone |
| GET | `/api/jobs/:id` | anyone (closed jobs: owner/admin) |
| GET | `/api/jobs/mine` | employer |
| POST / PATCH / DELETE | `/api/jobs` · `/api/jobs/:id` | employer (owner) / admin |
| POST | `/api/jobs/:id/apply` (multipart: `resume`, `coverNote`) | seeker |
| GET | `/api/jobs/:id/applications?status=` | employer (owner) / admin |
| GET | `/api/applications/me` | seeker |
| PATCH / DELETE | `/api/applications/:id` | employer (status) / seeker (withdraw) |
| GET | `/api/applications/:id/resume` | seeker, employer (owner), admin |
| GET / PATCH | `/api/admin/stats` · `/api/admin/companies` · `/api/admin/companies/:id` · `/api/admin/users/:id` | admin |

Full request and response shapes are in Swagger.

### Example

```bash
# log in
curl -X POST http://localhost:4000/api/auth/login -H "Content-Type: application/json" \
  -d '{"email":"seeker@demo.in","password":"Demo12345"}'

# search jobs in Pune that use React, page 1
curl "http://localhost:4000/api/jobs?city=Pune&skills=React&page=1&limit=10"

# apply with a resume
curl -X POST http://localhost:4000/api/jobs/<JOB_ID>/apply -H "Authorization: Bearer <TOKEN>" \
  -F "resume=@cv.pdf;type=application/pdf" -F "coverNote=I would love to join"
```

## Data model

```
User (id, name, email, passwordHash, role, blocked)
 ├─ RefreshToken (tokenHash, expiresAt, revokedAt)
 ├─ Company (name, city, website, approved)  ← one per employer
 │    └─ Job (title, description, skills[], city, type, salaryMin, salaryMax, status)
 │         └─ Application (resumePath, coverNote, status)  unique(jobId, seekerId)
 └─ Application (as seeker)
```

## Run it locally

```bash
npm install
cp .env.example .env          # paste your PostgreSQL URL (a free Supabase or Neon project works)
npx prisma migrate deploy     # create the tables
npm run seed:demo             # admin from .env + demo employer, seeker and 3 jobs
npm run dev                   # http://localhost:4000/api/docs
```

Demo logins (password `Demo12345`): `hr@demo-tech.in` (employer), `seeker@demo.in` (seeker).

## Tests

```bash
npm test
```

61 tests (Jest + Supertest) cover auth, token rotation and reuse, validation, search and pagination, ownership rules, upload checks, the status state machine, admin actions and security headers. Tests start their **own throw-away PostgreSQL** (via `embedded-postgres`) and run the real migrations, so they never touch your database. In CI they use a PostgreSQL service container instead.

## Deploy (Render, free)

1. Push to GitHub. On [render.com](https://render.com): **New → Blueprint** → choose this repo (it reads `render.yaml`).
2. Set `DATABASE_URL` (Supabase → Project Settings → Database → **Session pooler** connection string).
3. Render builds, runs the migrations and starts the API. Run `npm run seed` once from your computer against the same `DATABASE_URL` to create the admin.

## Roadmap

- Store resumes in cloud storage (Cloudinary / S3). Render's free disk is wiped on every deploy.
- Forgot-password email, email verification.
- Saved jobs and job alerts.
- A React front end.
