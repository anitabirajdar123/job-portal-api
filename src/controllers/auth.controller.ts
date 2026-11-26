import type { Request, Response } from "express";
import * as auth from "../services/auth.service";

export const register = async (req: Request, res: Response) => { res.status(201).json(await auth.register(req.body)); };
export const login = async (req: Request, res: Response) => { res.json(await auth.login(req.body.email, req.body.password)); };
export const refresh = async (req: Request, res: Response) => { res.json(await auth.refresh(req.body.refreshToken)); };
export const logout = async (req: Request, res: Response) => { await auth.logout(req.body.refreshToken); res.status(204).end(); };
export const me = async (req: Request, res: Response) => { res.json(await auth.me(req.user!.id)); };
