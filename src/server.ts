import { createApp } from "./app";
import { env } from "./lib/env";
import { prisma } from "./lib/prisma";

const server = createApp().listen(env.PORT, () => {
  console.log(`Job Portal API on http://localhost:${env.PORT}  ·  docs: http://localhost:${env.PORT}/api/docs`);
});

// Finish open requests and close the database cleanly when the host stops the app.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.close(async () => { await prisma.$disconnect(); process.exit(0); }));
}
