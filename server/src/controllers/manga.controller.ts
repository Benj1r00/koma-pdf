import type { NextFunction, Request, Response } from "express";
import {
  cancelDownloadJob,
  getDownloadJobFile,
  getDownloadJobSnapshot,
  subscribeToDownloadJob,
} from "../services/downloadJob.service.js";
import * as mangaService from "../services/manga.service.js";
import type { HttpError } from "../types/manga.js";

const badRequest = (message: string): HttpError => {
  const err: HttpError = new Error(message);
  err.status = 400;
  return err;
};

const parseIdParam = (rawId: string | string[] | undefined): number | null => {
  if (typeof rawId !== "string") {
    return null;
  }
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return null;
  }
  return id;
};

export const parseManga = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const { url } = (req.body as { url?: unknown } | undefined) ?? {};

  if (typeof url !== "string" || !url.trim()) {
    next(badRequest("Поле url є обов’язковим"));
    return;
  }

  const result = await mangaService.processMangaUrl(url.trim());
  res.status(200).json(result);
};

export const getMangas = (_req: Request, res: Response): void => {
  const mangas = mangaService.listSavedMangas();
  res.json(mangas);
};

export const checkMangaUpdates = async (_req: Request, res: Response): Promise<void> => {
  const result = await mangaService.checkAllMangasForUpdates();
  res.json(result);
};

export const acknowledgeUpdates = (req: Request, res: Response, next: NextFunction): void => {
  const mangaId = parseIdParam(req.params.id);
  if (!mangaId) {
    next(badRequest("Некоректний ідентифікатор манги"));
    return;
  }

  mangaService.acknowledgeMangaUpdates(mangaId);
  res.json({ acknowledgedId: mangaId });
};

export const updateMangaRating = (req: Request, res: Response, next: NextFunction): void => {
  const mangaId = parseIdParam(req.params.id);
  if (!mangaId) {
    next(badRequest("Некоректний ідентифікатор манги"));
    return;
  }

  const { rating } = (req.body as { rating?: unknown } | undefined) ?? {};
  const isValidScore =
    rating === null ||
    (typeof rating === "number" && Number.isInteger(rating) && rating >= 1 && rating <= 10);

  if (!isValidScore) {
    next(badRequest("Рейтинг повинен бути цілим числом від 1 до 10 або null"));
    return;
  }

  const result = mangaService.setMangaRating(mangaId, rating);
  res.json(result);
};

export const getMangaById = (req: Request, res: Response, next: NextFunction): void => {
  const mangaId = parseIdParam(req.params.id);
  if (!mangaId) {
    next(badRequest("Некоректний ідентифікатор манги"));
    return;
  }

  const details = mangaService.getMangaDetails(mangaId);
  res.json(details);
};

export const deleteManga = (req: Request, res: Response, next: NextFunction): void => {
  const mangaId = parseIdParam(req.params.id);
  if (!mangaId) {
    next(badRequest("Некоректний ідентифікатор манги"));
    return;
  }

  const { mangas, groups } = mangaService.deleteManga(mangaId);
  res.json({ deletedId: mangaId, mangas, groups });
};

export const getMangaCover = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const mangaId = parseIdParam(req.params.id);
  if (!mangaId) {
    next(badRequest("Некоректний ідентифікатор манги"));
    return;
  }

  const { buffer, contentType } = await mangaService.getMangaCover(mangaId);
  res.setHeader("Content-Type", contentType);
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.send(buffer);
};

export const downloadMangaPdf = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const mangaId = parseIdParam(req.params.id);
  if (!mangaId) {
    next(badRequest("Некоректний ідентифікатор манги"));
    return;
  }

  const { chapterIds, mode } =
    (req.body as { chapterIds?: unknown; mode?: unknown } | undefined) ?? {};
  if (
    !Array.isArray(chapterIds) ||
    chapterIds.length === 0 ||
    !chapterIds.every((id) => typeof id === "number" && Number.isInteger(id) && id > 0)
  ) {
    next(badRequest("Передайте непорожній масив chapterIds (числових ID глав)"));
    return;
  }

  const downloadMode = mode === "volumes" ? "volumes" : "chapters";

  const { filename, fallbackFilename, pdfBuffer } =
    await mangaService.generatePdfForSelectedChapters(mangaId, chapterIds, downloadMode);

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${fallbackFilename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
  );
  res.send(pdfBuffer);
};

export const createPdfDownloadJob = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  const mangaId = parseIdParam(req.params.id);
  if (!mangaId) {
    next(badRequest("Некоректний ідентифікатор манги"));
    return;
  }

  const { chapterIds, mode } =
    (req.body as { chapterIds?: unknown; mode?: unknown } | undefined) ?? {};
  if (
    !Array.isArray(chapterIds) ||
    chapterIds.length === 0 ||
    !chapterIds.every((id) => typeof id === "number" && Number.isInteger(id) && id > 0)
  ) {
    next(badRequest("Передайте непорожній масив chapterIds (числових ID глав)"));
    return;
  }

  const downloadMode = mode === "volumes" ? "volumes" : "chapters";
  const jobId = mangaService.startPdfDownloadJob(mangaId, chapterIds, downloadMode);
  res.status(202).json({ jobId });
};

export const streamDownloadJobEvents = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  const jobId = typeof req.params.jobId === "string" ? req.params.jobId : "";
  if (!jobId || !getDownloadJobSnapshot(jobId)) {
    next(badRequest("Задачу завантаження не знайдено"));
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const unsubscribe = subscribeToDownloadJob(jobId, (snapshot) => {
    res.write(`data: ${JSON.stringify(snapshot)}\n\n`);
    if (
      snapshot.stage === "done" ||
      snapshot.stage === "cancelled" ||
      snapshot.stage === "error"
    ) {
      res.end();
    }
  });

  req.on("close", () => {
    unsubscribe?.();
  });
};

export const cancelPdfDownloadJob = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  const jobId = typeof req.params.jobId === "string" ? req.params.jobId : "";
  const snapshot = jobId ? cancelDownloadJob(jobId) : null;
  if (!snapshot) {
    const err: HttpError = new Error("Задачу завантаження не знайдено");
    err.status = 404;
    next(err);
    return;
  }

  res.json(snapshot);
};

export const downloadJobFile = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  const jobId = typeof req.params.jobId === "string" ? req.params.jobId : "";
  const file = jobId ? getDownloadJobFile(jobId) : null;
  if (!file) {
    const err: HttpError = new Error("Файл іще не готовий або задача не знайдена");
    err.status = 404;
    next(err);
    return;
  }

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${file.fallbackFilename}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
  );
  res.send(file.pdfBuffer);
};

export const openLibraryFolder = (req: Request, res: Response): void => {
  const { filePath } = (req.body as { filePath?: unknown } | undefined) ?? {};
  const targetPath = mangaService.openSavedLocation(
    typeof filePath === "string" ? filePath : undefined,
  );
  res.json({ openedPath: targetPath });
};
