import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import { env } from "../lib/env";
import { badRequest } from "../lib/errors";

export const MAX_RESUME_BYTES = 2 * 1024 * 1024;
fs.mkdirSync(env.UPLOAD_DIR, { recursive: true });

/** Resumes: PDF only, max 2 MB, saved under a random name (never the user's file name). */
export const resumeUpload = multer({
  storage: multer.diskStorage({
    destination: env.UPLOAD_DIR,
    filename: (_req, _file, cb) => cb(null, `${crypto.randomUUID()}.pdf`),
  }),
  limits: { fileSize: MAX_RESUME_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype !== "application/pdf" || path.extname(file.originalname).toLowerCase() !== ".pdf") {
      return cb(badRequest("Resume must be a PDF file"));
    }
    cb(null, true);
  },
}).single("resume");

/** A real PDF starts with "%PDF-". The browser-sent type alone can be faked. */
export function looksLikePdf(filePath: string): boolean {
  const fd = fs.openSync(filePath, "r");
  try {
    const buf = Buffer.alloc(5);
    fs.readSync(fd, buf, 0, 5, 0);
    return buf.toString("latin1") === "%PDF-";
  } finally { fs.closeSync(fd); }
}

export const removeFile = (p?: string) => { if (p) fs.rm(p, { force: true }, () => undefined); };
