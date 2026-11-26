import fs from "node:fs";

export default async function globalTeardown() {
  if (globalThis.__PG__) await globalThis.__PG__.stop();
  fs.rmSync(".uploads-test", { recursive: true, force: true });
}
