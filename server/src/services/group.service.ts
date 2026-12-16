import {
  createMangaGroup,
  deleteGroupById,
  getAllGroups,
  getAllMangas,
  getGroupById,
  getMangaWithChaptersById,
  updateGroupRating,
  updateMangaGroup,
} from "../db/database.js";
import type { HttpError, MangaGroup, MangaListItem } from "../types/manga.js";

const createHttpError = (message: string, status: number): HttpError => {
  const err: HttpError = new Error(message);
  err.status = status;
  return err;
};

export interface GroupMutationResult {
  group: MangaGroup;
  groups: MangaGroup[];
  mangas: MangaListItem[];
}

const assertMangasExist = (mangaIds: number[]): void => {
  for (const mangaId of mangaIds) {
    if (!getMangaWithChaptersById(mangaId)) {
      throw createHttpError(`Мангу #${mangaId} не знайдено в базі даних`, 404);
    }
  }
};

export function listGroups(): MangaGroup[] {
  return getAllGroups();
}

export function createGroup(title: string, mangaIds: number[]): GroupMutationResult {
  const uniqueIds = Array.from(new Set(mangaIds));
  if (uniqueIds.length === 0) {
    throw createHttpError("Оберіть хоча б одну мангу для групи", 400);
  }

  assertMangasExist(uniqueIds);
  const group = createMangaGroup(title, uniqueIds);

  return {
    group,
    groups: getAllGroups(),
    mangas: getAllMangas(),
  };
}

export function editGroup(
  groupId: number,
  updates: { title?: string; mangaIds?: number[] },
): GroupMutationResult {
  const payload: { title?: string; mangaIds?: number[] } = {};

  if (updates.title !== undefined) {
    payload.title = updates.title;
  }

  if (updates.mangaIds !== undefined) {
    const uniqueIds = Array.from(new Set(updates.mangaIds));
    if (uniqueIds.length === 0) {
      throw createHttpError("У групі має бути хоча б одна манга", 400);
    }
    assertMangasExist(uniqueIds);
    payload.mangaIds = uniqueIds;
  }

  const updated = updateMangaGroup(groupId, payload);
  if (!updated) {
    throw createHttpError("Групу не знайдено", 404);
  }

  return {
    group: updated,
    groups: getAllGroups(),
    mangas: getAllMangas(),
  };
}

export function disbandGroup(
  groupId: number,
): { deletedGroupId: number; groups: MangaGroup[]; mangas: MangaListItem[] } {
  const deleted = deleteGroupById(groupId);
  if (!deleted) {
    throw createHttpError("Групу не знайдено", 404);
  }

  return {
    deletedGroupId: groupId,
    groups: getAllGroups(),
    mangas: getAllMangas(),
  };
}

export function setGroupRating(
  groupId: number,
  rating: number | null,
): GroupMutationResult {
  const group = getGroupById(groupId);
  if (!group) {
    throw createHttpError("Групу не знайдено", 404);
  }

  if (rating !== null && !group.isCompleted) {
    throw createHttpError(
      "Оцінити групу можна лише після скачування всіх глав усіх її частин",
      400,
    );
  }

  updateGroupRating(groupId, rating);
  const updated = getGroupById(groupId);
  if (!updated) {
    throw createHttpError("Не вдалося оновити рейтинг групи", 500);
  }

  return {
    group: updated,
    groups: getAllGroups(),
    mangas: getAllMangas(),
  };
}
