import type { NextFunction, Request, Response } from "express";
import * as groupService from "../services/group.service.js";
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

const isPositiveIntArray = (value: unknown): value is number[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((id) => typeof id === "number" && Number.isInteger(id) && id > 0);

export const getGroups = (_req: Request, res: Response): void => {
  res.json(groupService.listGroups());
};

export const createGroup = (req: Request, res: Response, next: NextFunction): void => {
  const { title, mangaIds } =
    (req.body as { title?: unknown; mangaIds?: unknown } | undefined) ?? {};

  if (typeof title !== "string" || !title.trim()) {
    next(badRequest("Вкажіть назву групи"));
    return;
  }

  if (!isPositiveIntArray(mangaIds)) {
    next(badRequest("Оберіть хоча б одну мангу для групи"));
    return;
  }

  const result = groupService.createGroup(title.trim(), mangaIds);
  res.status(201).json(result);
};

export const updateGroup = (req: Request, res: Response, next: NextFunction): void => {
  const groupId = parseIdParam(req.params.id);
  if (!groupId) {
    next(badRequest("Некоректний ідентифікатор групи"));
    return;
  }

  const { title, mangaIds } =
    (req.body as { title?: unknown; mangaIds?: unknown } | undefined) ?? {};

  const updates: { title?: string; mangaIds?: number[] } = {};

  if (title !== undefined) {
    if (typeof title !== "string" || !title.trim()) {
      next(badRequest("Назва групи не може бути порожньою"));
      return;
    }
    updates.title = title.trim();
  }

  if (mangaIds !== undefined) {
    if (!isPositiveIntArray(mangaIds)) {
      next(badRequest("Передайте непорожній список манг для групи"));
      return;
    }
    updates.mangaIds = mangaIds;
  }

  const result = groupService.editGroup(groupId, updates);
  res.json(result);
};

export const deleteGroup = (req: Request, res: Response, next: NextFunction): void => {
  const groupId = parseIdParam(req.params.id);
  if (!groupId) {
    next(badRequest("Некоректний ідентифікатор групи"));
    return;
  }

  const result = groupService.disbandGroup(groupId);
  res.json(result);
};

export const updateGroupRating = (req: Request, res: Response, next: NextFunction): void => {
  const groupId = parseIdParam(req.params.id);
  if (!groupId) {
    next(badRequest("Некоректний ідентифікатор групи"));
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

  const result = groupService.setGroupRating(groupId, rating);
  res.json(result);
};
