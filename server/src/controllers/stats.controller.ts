import type { NextFunction, Request, Response } from "express";
import * as statsService from "../services/stats.service.js";
import type { HttpError } from "../types/manga.js";

const badRequest = (message: string): HttpError => {
  const err: HttpError = new Error(message);
  err.status = 400;
  return err;
};

export const getStats = async (_req: Request, res: Response): Promise<void> => {
  const stats = await statsService.getArchiveStats();
  res.json(stats);
};

export const setLibraryFolder = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const { folderPath, resetToDefault } =
    (req.body as { folderPath?: unknown; resetToDefault?: unknown } | undefined) ?? {};

  if (resetToDefault === true) {
    const stats = await statsService.updateLibraryFolder(null);
    res.json(stats);
    return;
  }

  if (typeof folderPath !== "string" || !folderPath.trim()) {
    next(badRequest("Вкажіть шлях до папки з PDF"));
    return;
  }

  const stats = await statsService.updateLibraryFolder(folderPath);
  res.json(stats);
};
