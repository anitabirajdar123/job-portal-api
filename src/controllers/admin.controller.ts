import type { Request, Response } from "express";
import * as admin from "../services/admin.service";

export const stats = async (_req: Request, res: Response) => { res.json(await admin.stats()); };
export const companies = async (req: Request, res: Response) => { res.json(await admin.listCompanies((req.query as { approved?: boolean }).approved)); };
export const approveCompany = async (req: Request, res: Response) => { res.json(await admin.setCompanyApproved(req.params.id, req.body.approved)); };
export const blockUser = async (req: Request, res: Response) => { res.json(await admin.setUserBlocked(req.params.id, req.body.blocked, req.user!.id)); };
