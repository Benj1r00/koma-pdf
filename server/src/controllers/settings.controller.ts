import type { NextFunction, Request, Response } from "express";
import * as settingsService from "../services/settings.service.js";
import type { HttpError } from "../types/manga.js";

const badRequest = (message: string): HttpError => {
  const err: HttpError = new Error(message);
  err.status = 400;
  return err;
};

export const getSettings = async (_req: Request, res: Response): Promise<void> => {
  const settings = await settingsService.getAppSettings();
  res.json(settings);
};

export const patchSettings = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const { autoCheckUpdates, libraryFolder, resetLibraryFolder } =
    (req.body as {
      autoCheckUpdates?: unknown;
      libraryFolder?: unknown;
      resetLibraryFolder?: unknown;
    } | undefined) ?? {};

  const updates: {
    autoCheckUpdates?: boolean;
    libraryFolder?: string;
    resetLibraryFolder?: boolean;
  } = {};

  if (autoCheckUpdates !== undefined) {
    if (typeof autoCheckUpdates !== "boolean") {
      next(badRequest("autoCheckUpdates має бути boolean"));
      return;
    }
    updates.autoCheckUpdates = autoCheckUpdates;
  }

  if (resetLibraryFolder === true) {
    updates.resetLibraryFolder = true;
  } else if (libraryFolder !== undefined) {
    if (typeof libraryFolder !== "string" || !libraryFolder.trim()) {
      next(badRequest("Вкажіть шлях до папки з PDF"));
      return;
    }
    updates.libraryFolder = libraryFolder;
  }

  const settings = await settingsService.updateAppSettings(updates);
  res.json(settings);
};

export const clearCache = async (_req: Request, res: Response): Promise<void> => {
  const result = await settingsService.clearBrowserCaches();
  res.json(result);
};

export const launchLoginBrowser = async (_req: Request, res: Response): Promise<void> => {
  const settings = await settingsService.openMangaLibLoginWindow();
  res.json(settings);
};
