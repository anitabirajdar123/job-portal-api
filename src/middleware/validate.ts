import type { NextFunction, Request, Response, RequestHandler } from "express";
import type { ZodTypeAny } from "zod";
import { badRequest } from "../lib/errors";

/** Checks body / query / params against a Zod schema and replaces them with the clean, typed values. */
export const validate = (schemas: { body?: ZodTypeAny; query?: ZodTypeAny; params?: ZodTypeAny }) =>
  (req: Request, _res: Response, next: NextFunction) => {
    for (const part of ["params", "query", "body"] as const) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(req[part]);
      if (!result.success) {
        const fields = result.error.issues.map((i) => ({ field: i.path.join(".") || part, message: i.message }));
        return next(badRequest("Some fields are not valid", fields));
      }
      // req.query is a getter in Express; define it so the parsed values are used.
      Object.defineProperty(req, part, { value: result.data, writable: true, configurable: true });
    }
    next();
  };

/** Lets async route handlers throw; the error goes to the error handler instead of crashing. */
export const asyncHandler = (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => { fn(req, res, next).catch(next); };
