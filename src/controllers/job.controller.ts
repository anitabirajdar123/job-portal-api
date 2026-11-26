import type { Request, Response } from "express";
import * as jobs from "../services/job.service";
import type { ListJobsQuery } from "../validators/schemas";

export const list = async (req: Request, res: Response) => { res.json(await jobs.listJobs(req.query as unknown as ListJobsQuery)); };
export const get = async (req: Request, res: Response) => { res.json(await jobs.getJob(req.params.id, req.user)); };
export const create = async (req: Request, res: Response) => { res.status(201).json(await jobs.createJob(req.user!.id, req.body)); };
export const update = async (req: Request, res: Response) => { res.json(await jobs.updateJob(req.params.id, req.user!.id, req.user!.role, req.body)); };
export const close = async (req: Request, res: Response) => { res.json(await jobs.closeJob(req.params.id, req.user!.id, req.user!.role)); };
export const mine = async (req: Request, res: Response) => { res.json(await jobs.myJobs(req.user!.id)); };
