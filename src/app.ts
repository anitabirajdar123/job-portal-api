import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import swaggerUi from "swagger-ui-express";
import { env } from "./lib/env";
import { api } from "./routes";
import { openapi } from "./docs/openapi";
import { errorHandler, notFoundHandler } from "./middleware/error";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1); // behind Render's proxy, so rate limits see the real visitor IP

  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN === "*" ? "*" : env.CORS_ORIGIN.split(",").map((s) => s.trim()) }));
  app.use(express.json({ limit: "100kb" }));
  app.use(rateLimit({ windowMs: 15 * 60_000, limit: env.NODE_ENV === "test" ? 100_000 : 300, standardHeaders: "draft-7", legacyHeaders: false }));

  app.get("/", (_req, res) => res.json({ name: "Job Portal API", docs: "/api/docs", health: "/health" }));
  app.get("/health", (_req, res) => res.json({ status: "ok", time: new Date().toISOString() }));

  // Swagger UI needs inline scripts, so helmet's strict policy is relaxed for this page only.
  app.use("/api/docs", helmet({ contentSecurityPolicy: false }), swaggerUi.serve, swaggerUi.setup(openapi, { customSiteTitle: "Job Portal API docs" }));
  app.get("/api/openapi.json", (_req, res) => res.json(openapi));

  app.use("/api", api);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
