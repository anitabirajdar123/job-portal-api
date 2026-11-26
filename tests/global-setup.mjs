// Starts a throw-away PostgreSQL for the tests (unless TEST_DATABASE_URL is given, as in CI),
// then creates the tables with the real migrations.
import { execSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { url } = require("./test-env.cjs");

export default async function globalSetup() {
  if (!process.env.TEST_DATABASE_URL) {
    const { default: EmbeddedPostgres } = await import("embedded-postgres");
    fs.rmSync(".pgdata-test", { recursive: true, force: true });
    const pg = new EmbeddedPostgres({ databaseDir: ".pgdata-test", user: "postgres", password: "postgres", port: 54329, persistent: false, onLog: () => {} });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase("jobportal_test");
    globalThis.__PG__ = pg;
  }
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: url }, stdio: "ignore" });
}
