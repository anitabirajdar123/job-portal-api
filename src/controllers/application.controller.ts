import path from "node:path";
import type { Request, Response } from "express";
import * as apps from "../services/application.service";
import { badRequest } from "../lib/errors";
import { looksLikePdf, removeFile } from "../middleware/upload";
import { applyBody } from "../validators/schemas";

export const apply = async (req: Request, res: Response) => {
  const file = req.file;
  if (!file) throw badRequest("Attach your resume as a PDF in the 'resume' field");
  try {
    if (!looksLikePdf(file.path)) throw badRequest("Resume must be a real PDF file");
    // Checked here, not by a validator before the upload, so a bad note also removes the saved file.
    const parsed = applyBody.safeParse(req.body);
    if (!parsed.success) throw badRequest("Cover note must be 1000 characters or fewer");
    const created = await apps.apply(req.params.id, req.user!.id, file.path, parsed.data.coverNote || undefined);
    res.status(201).json(created);
  } catch (e) {
    removeFile(file.path); // nothing saved, so do not keep the file
    throw e;
  }
};

export const mine = async (req: Request, res: Response) => { res.json(await apps.myApplications(req.user!.id)); };
export const forJob = async (req: Request, res: Response) => {
  res.json(await apps.applicantsForJob(req.params.id, req.user!.id, req.user!.role, req.query as never));
};
export const setStatus = async (req: Request, res: Response) => {
  res.json(await apps.setStatus(req.params.id, req.user!.id, req.user!.role, req.body.status));
};
export const withdraw = async (req: Request, res: Response) => {
  removeFile(await apps.withdraw(req.params.id, req.user!.id));
  res.status(204).end();
};
export const resume = async (req: Request, res: Response) => {
  const file = await apps.resumeFor(req.params.id, req.user!.id, req.user!.role);
  res.download(path.resolve(file), `resume-${req.params.id.slice(0, 8)}.pdf`);
};
