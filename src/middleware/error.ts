import type { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { MulterError } from "multer";
import { AppError } from "../lib/errors";
import { env } from "../lib/env";

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({ error: { code: "NOT_FOUND", message: `No route for ${req.method} ${req.path}` } });
}

/** One place turns every error into the same JSON shape: { error: { code, message, details? } }. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
  }
  if (err instanceof MulterError) {
    const message = err.code === "LIMIT_FILE_SIZE" ? "Resume must be 2 MB or smaller" : err.message;
    return res.status(400).json({ error: { code: "BAD_UPLOAD", message } });
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") return res.status(409).json({ error: { code: "CONFLICT", message: "This already exists" } });
    if (err.code === "P2025") return res.status(404).json({ error: { code: "NOT_FOUND", message: "Not found" } });
  }
  if (err instanceof SyntaxError && "body" in (err as object)) {
    return res.status(400).json({ error: { code: "BAD_JSON", message: "The request body is not valid JSON" } });
  }
  if (env.NODE_ENV !== "test") console.error(err);
  res.status(500).json({ error: { code: "SERVER_ERROR", message: "Something went wrong on our side" } });
}
