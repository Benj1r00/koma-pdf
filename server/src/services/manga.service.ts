import { spawn } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import {
  clearMangaUpdateBadges,
  deleteMangaById,
  getAllGroups,
  getAllMangas,
  getChapterPageUrls,
  getGroupById,
  getMangaChapterSnapshots,
  getMangaWithChaptersById,
  getSelectedChapters,
  markChaptersConverted,
  recordMangaUpdateStats,
  saveChapterPageUrls,
  touchMangaCheckedAt,
  updateMangaRating,
  upsertMangaWithChapters,
} from "../db/database.js";
import type {
  HttpError,
  MangaGroup,
  MangaListItem,
  MangaRecord,
  MangaWithChapters,
  UpdateCheckResult,
} from "../types/manga.js";
import { withPersistentContext } from "./browser.service.js";
import {
  completeDownloadJob,
  createDownloadJob,
  failDownloadJob,
  getDownloadJobAbortSignal,
  updateDownloadJob,
  type DownloadStage,
} from "./downloadJob.service.js";
import {
  downloadImage,
  fetchCoverImage,
  parseChapterImages,
  parseMangaMetaAndChapters,
  sleepWithAbort,
} from "./parser.service.js";
import { buildPdfFromImages } from "./pdf.service.js";
import { getConfiguredLibraryFolder } from "./stats.service.js";

const MAX_INCREMENTAL_IMAGE_PARSE = 20;
const CHAPTER_PACING_MS = 450;

let activeUpdateCheckPromise: Promise<UpdateCheckResult> | null = null;

const createHttpError = (message: string, status: number): HttpError => {
  const err: HttpError = new Error(message);
  err.status = status;
  return err;
};

const throwIfAborted = (signal?: AbortSignal): void => {
  if (signal?.aborted) {
    const err = new Error("Завантаження скасовано користувачем");
    err.name = "AbortError";
    throw err;
  }
};

const runWithConcurrency = async <T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
  signal?: AbortSignal,
): Promise<R[]> => {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      throwIfAborted(signal);
      const currentIndex = nextIndex++;
      const item = items[currentIndex];
      if (item !== undefined) {
        results[currentIndex] = await worker(item);
      }
    }
  });

  await Promise.all(runners);
  return results;
};

export async function processMangaUrl(rawUrl: string): Promise<MangaWithChapters> {
  try {
    const parsed = await parseMangaMetaAndChapters(rawUrl);
    if (parsed.chapters.length === 0) {
      throw createHttpError(
        "Не знайдено жодної доступної глави (для 18+ манги перевірте авторизацію через npm run login)",
        404,
      );
    }
    return upsertMangaWithChapters(parsed);
  } catch (err) {
    if (err instanceof Error && "status" in err) {
      throw err;
    }
    const message = err instanceof Error ? err.message : "Не вдалося обробити посилання";
    throw createHttpError(message, 400);
  }
}

export function listSavedMangas(): MangaListItem[] {
  return getAllMangas();
}

export function getMangaDetails(mangaId: number): MangaWithChapters {
  const details = getMangaWithChaptersById(mangaId);
  if (!details) {
    throw createHttpError("Мангу не знайдено в базі даних", 404);
  }
  return details;
}

export function deleteManga(mangaId: number): {
  mangas: MangaListItem[];
  groups: MangaGroup[];
} {
  const deleted = deleteMangaById(mangaId);
  if (!deleted) {
    throw createHttpError("Мангу не знайдено в базі даних", 404);
  }
  return {
    mangas: getAllMangas(),
    groups: getAllGroups(),
  };
}

export function acknowledgeMangaUpdates(mangaId: number): void {
  const cleared = clearMangaUpdateBadges(mangaId);
  if (!cleared) {
    throw createHttpError("Мангу не знайдено в базі даних", 404);
  }
}

export function setMangaRating(
  mangaId: number,
  rating: number | null,
): { manga: MangaRecord; mangas: MangaListItem[]; groups: MangaGroup[] } {
  const details = getMangaWithChaptersById(mangaId);
  if (!details) {
    throw createHttpError("Мангу не знайдено в базі даних", 404);
  }

  if (rating !== null && !details.manga.isCompleted) {
    throw createHttpError(
      "Оцінити мангу можна лише після скачування всіх її глав",
      400,
    );
  }

  updateMangaRating(mangaId, rating);
  const updated = getMangaWithChaptersById(mangaId);
  if (!updated) {
    throw createHttpError("Не вдалося оновити рейтинг манги", 500);
  }

  return {
    manga: updated.manga,
    mangas: getAllMangas(),
    groups: getAllGroups(),
  };
}

export async function checkAllMangasForUpdates(): Promise<UpdateCheckResult> {
  if (activeUpdateCheckPromise) {
    return activeUpdateCheckPromise;
  }

  activeUpdateCheckPromise = (async () => {
    const savedMangas = getAllMangas();
    if (savedMangas.length === 0) {
      return {
        checkedCount: 0,
        updatedMangaIds: [],
        mangas: [],
        groups: [],
      };
    }

    const updatedMangaIds: number[] = [];

    await withPersistentContext(async (context) => {
      for (const manga of savedMangas) {
        try {
          const existing = getMangaChapterSnapshots(manga.id);
          const parsed = await parseMangaMetaAndChapters(manga.url, context);
          const newChapters = parsed.chapters.filter(
            (chapter) => !existing.externalIds.has(chapter.externalId),
          );

          if (newChapters.length === 0) {
            touchMangaCheckedAt(manga.id);
            continue;
          }

          const newExternalIdSet = new Set(newChapters.map((ch) => ch.externalId));
          const newVolumes = new Set(
            newChapters
              .map((ch) => ch.volume)
              .filter((volume) => !existing.volumes.has(volume)),
          );

          const updatedDetails = upsertMangaWithChapters(parsed);
          recordMangaUpdateStats(manga.id, newVolumes.size, newChapters.length);
          updatedMangaIds.push(manga.id);

          // Додатково допаршуємо посилання на сторінки для нових глав
          const chaptersToParsePages = updatedDetails.chapters
            .filter((ch) => newExternalIdSet.has(ch.externalId) && !ch.pagesCached)
            .slice(0, MAX_INCREMENTAL_IMAGE_PARSE);

          for (let chapterIndex = 0; chapterIndex < chaptersToParsePages.length; chapterIndex++) {
            const chapter = chaptersToParsePages[chapterIndex]!;
            if (chapterIndex > 0) {
              await sleepWithAbort(CHAPTER_PACING_MS);
            }
            try {
              const pageUrls = await parseChapterImages(chapter.url, {
                existingContext: context,
                retries: 2,
              });
              if (pageUrls.length > 0) {
                saveChapterPageUrls(chapter.id, pageUrls);
              }
            } catch (chapterErr) {
              console.error(
                `Не вдалося допарсити сторінки глави ${chapter.volume}/${chapter.number} (${manga.slug}):`,
                chapterErr,
              );
            }
          }
        } catch (err) {
          console.error(`Помилка перевірки оновлень для ${manga.slug}:`, err);
        }
      }
    });

    return {
      checkedCount: savedMangas.length,
      updatedMangaIds,
      mangas: getAllMangas(),
      groups: getAllGroups(),
    };
  })().finally(() => {
    activeUpdateCheckPromise = null;
  });

  return activeUpdateCheckPromise;
}

export async function getMangaCover(
  mangaId: number,
): Promise<{ buffer: Buffer; contentType: string }> {
  const details = getMangaWithChaptersById(mangaId);
  if (!details || !details.manga.coverUrl) {
    throw createHttpError("Обкладинку не знайдено", 404);
  }

  try {
    return await fetchCoverImage(details.manga.coverUrl);
  } catch {
    throw createHttpError("Не вдалося завантажити обкладинку", 502);
  }
}

const WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

const sanitizeFilename = (name: string): string => {
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/, "");

  if (!cleaned || cleaned === "." || cleaned === "..") {
    return "";
  }

  return WINDOWS_RESERVED_NAMES.test(cleaned) ? `${cleaned}_` : cleaned;
};

export function resolveMangaOutputDirectory(manga: MangaRecord): string {
  const libraryFolder = getConfiguredLibraryFolder();
  const titleFolder =
    sanitizeFilename(manga.title) ||
    sanitizeFilename(manga.slug) ||
    `manga_${manga.id}`;

  if (manga.groupId !== null) {
    const group = getGroupById(manga.groupId);
    if (group) {
      const groupFolder = sanitizeFilename(group.title) || `Група ${group.id}`;
      return path.join(libraryFolder, groupFolder, titleFolder);
    }
  }

  return path.join(libraryFolder, titleFolder);
}

export type DownloadRangeMode = "volumes" | "chapters";

const formatDownloadRange = (
  first: { volume: string; number: string },
  last: { volume: string; number: string },
  count: number,
  mode: DownloadRangeMode,
): string => {
  if (mode === "volumes") {
    return first.volume === last.volume
      ? `Том ${first.volume}`
      : `Том ${first.volume}-${last.volume}`;
  }
  if (count === 1) {
    return `Том ${first.volume} Гл. ${first.number}`;
  }
  if (first.volume === last.volume) {
    return `Том ${first.volume} Гл. ${first.number}-${last.number}`;
  }
  return `Том ${first.volume} Гл. ${first.number} - Том ${last.volume} Гл. ${last.number}`;
};

type PdfProgressReporter = (patch: {
  stage: DownloadStage;
  progress: number;
  current: number;
  total: number;
  message: string;
}) => void;

export async function generatePdfForSelectedChapters(
  mangaId: number,
  chapterIds: number[],
  mode: DownloadRangeMode = "chapters",
  onProgress?: PdfProgressReporter,
  signal?: AbortSignal,
): Promise<{
  filename: string;
  fallbackFilename: string;
  savedPath: string;
  pdfBuffer: Buffer;
}> {
  throwIfAborted(signal);

  const uniqueChapterIds = Array.from(new Set(chapterIds));
  if (uniqueChapterIds.length === 0) {
    throw createHttpError("Оберіть хоча б одну главу для завантаження", 400);
  }

  const mangaDetails = getMangaWithChaptersById(mangaId);
  if (!mangaDetails) {
    throw createHttpError("Мангу не знайдено в базі даних", 404);
  }

  const selectedChapters = getSelectedChapters(mangaId, uniqueChapterIds);
  if (selectedChapters.length === 0) {
    throw createHttpError("Обрані глави не знайдено для цієї манги", 404);
  }

  const cachedPagesMap = new Map<number, string[]>();
  const uncachedChapters = selectedChapters.filter((chapter) => {
    const cached = getChapterPageUrls(chapter.id);
    if (cached.length > 0) {
      cachedPagesMap.set(chapter.id, cached);
      return false;
    }
    return true;
  });

  if (uncachedChapters.length > 0) {
    onProgress?.({
      stage: "parsing",
      progress: 5,
      current: 0,
      total: uncachedChapters.length,
      message: `Отримання списку сторінок (0 з ${uncachedChapters.length} глав)...`,
    });

    await withPersistentContext(async (context) => {
      for (let i = 0; i < uncachedChapters.length; i++) {
        throwIfAborted(signal);
        if (i > 0) {
          await sleepWithAbort(CHAPTER_PACING_MS, signal);
        }

        const chapter = uncachedChapters[i]!;
        const currentProgress = 5 + Math.round((i / uncachedChapters.length) * 25);

        const pageUrls = await parseChapterImages(chapter.url, {
          existingContext: context,
          ...(signal ? { signal } : {}),
          retries: 4,
          onRetry: ({ attempt, maxAttempts, delayMs, reason }) => {
            const waitSeconds = Math.max(1, Math.round(delayMs / 1000));
            onProgress?.({
              stage: "parsing",
              progress: currentProgress,
              current: i,
              total: uncachedChapters.length,
              message: `${reason} Пауза ${waitSeconds} сек перед спробою ${attempt}/${maxAttempts} (Том ${chapter.volume}, Гл. ${chapter.number})...`,
            });
          },
        });
        throwIfAborted(signal);
        if (pageUrls.length > 0) {
          saveChapterPageUrls(chapter.id, pageUrls);
          cachedPagesMap.set(chapter.id, pageUrls);
        }

        const parsedCount = i + 1;
        onProgress?.({
          stage: "parsing",
          progress: 5 + Math.round((parsedCount / uncachedChapters.length) * 25),
          current: parsedCount,
          total: uncachedChapters.length,
          message: `Отримано посилання сторінок: ${parsedCount} з ${uncachedChapters.length} глав (Том ${chapter.volume}, Гл. ${chapter.number})`,
        });
      }
    });
  }

  throwIfAborted(signal);

  const allImageUrls = selectedChapters.flatMap(
    (chapter) => cachedPagesMap.get(chapter.id) ?? [],
  );

  if (allImageUrls.length === 0) {
    throw createHttpError("Не вдалося отримати зображення для обраних глав", 502);
  }

  let downloadedCount = 0;
  onProgress?.({
    stage: "downloading",
    progress: 30,
    current: 0,
    total: allImageUrls.length,
    message: `Завантаження зображень: 0 з ${allImageUrls.length}...`,
  });

  const imageBuffers = await runWithConcurrency(
    allImageUrls,
    4,
    async (imgUrl) => {
      const buffer = await downloadImage(imgUrl, signal);
      downloadedCount += 1;
      onProgress?.({
        stage: "downloading",
        progress: 30 + Math.round((downloadedCount / allImageUrls.length) * 55),
        current: downloadedCount,
        total: allImageUrls.length,
        message: `Завантаження зображень: ${downloadedCount} з ${allImageUrls.length}...`,
      });
      return buffer;
    },
    signal,
  );

  throwIfAborted(signal);

  onProgress?.({
    stage: "building_pdf",
    progress: 85,
    current: 0,
    total: imageBuffers.length,
    message: `Формування PDF (0 з ${imageBuffers.length} сторінок)...`,
  });

  const pdfBuffer = await buildPdfFromImages(
    imageBuffers,
    (current, total) => {
      onProgress?.({
        stage: "building_pdf",
        progress: 85 + Math.round((current / total) * 14),
        current,
        total,
        message: `Формування PDF: ${current} з ${total} сторінок...`,
      });
    },
    signal,
  );

  throwIfAborted(signal);

  markChaptersConverted(selectedChapters.map((chapter) => chapter.id));

  const firstChapter = selectedChapters[0]!;
  const lastChapter = selectedChapters[selectedChapters.length - 1]!;

  const titlePart = sanitizeFilename(mangaDetails.manga.title) || mangaDetails.manga.slug;
  const rangeLabel = formatDownloadRange(firstChapter, lastChapter, selectedChapters.length, mode);
  const filename = `${titlePart} — ${rangeLabel}.pdf`;

  const asciiRange =
    mode === "volumes"
      ? firstChapter.volume === lastChapter.volume
        ? `v${firstChapter.volume}`
        : `v${firstChapter.volume}-v${lastChapter.volume}`
      : selectedChapters.length === 1
        ? `v${firstChapter.volume}_ch${firstChapter.number}`
        : `v${firstChapter.volume}_ch${firstChapter.number}-v${lastChapter.volume}_ch${lastChapter.number}`;
  const safeSlug = mangaDetails.manga.slug.replace(/[^a-zA-Z0-9_-]/g, "_");
  const fallbackFilename = `${safeSlug}_${asciiRange}.pdf`;

  const outputDir = resolveMangaOutputDirectory(mangaDetails.manga);
  await fsp.mkdir(outputDir, { recursive: true });
  const savedPath = path.join(outputDir, filename);
  await fsp.writeFile(savedPath, pdfBuffer);

  return { filename, fallbackFilename, savedPath, pdfBuffer };
}

export function openSavedLocation(filePath?: string): string {
  const libraryFolder = path.resolve(getConfiguredLibraryFolder());
  fs.mkdirSync(libraryFolder, { recursive: true });

  let targetToOpen = libraryFolder;
  let selectFile = false;

  if (filePath) {
    const resolvedFile = path.resolve(filePath);
    const relative = path.relative(libraryFolder, resolvedFile);
    const isInsideLibrary =
      relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);

    if (isInsideLibrary && fs.existsSync(resolvedFile)) {
      targetToOpen = resolvedFile;
      selectFile = true;
    }
  }

  if (process.platform === "win32") {
    const args = selectFile ? ["/select,", targetToOpen] : [targetToOpen];
    const explorer = spawn("explorer.exe", args, {
      detached: true,
      stdio: "ignore",
    });
    explorer.unref();
  }

  return targetToOpen;
}

export function startPdfDownloadJob(
  mangaId: number,
  chapterIds: number[],
  mode: DownloadRangeMode = "chapters",
): string {
  const uniqueChapterIds = Array.from(new Set(chapterIds));
  if (uniqueChapterIds.length === 0) {
    throw createHttpError("Оберіть хоча б одну главу для завантаження", 400);
  }

  const mangaDetails = getMangaWithChaptersById(mangaId);
  if (!mangaDetails) {
    throw createHttpError("Мангу не знайдено в базі даних", 404);
  }

  const selectedChapters = getSelectedChapters(mangaId, uniqueChapterIds);
  if (selectedChapters.length === 0) {
    throw createHttpError("Обрані глави не знайдено для цієї манги", 404);
  }

  const jobId = createDownloadJob();
  const signal = getDownloadJobAbortSignal(jobId) ?? undefined;

  void generatePdfForSelectedChapters(
    mangaId,
    uniqueChapterIds,
    mode,
    (patch) => {
      updateDownloadJob(jobId, patch);
    },
    signal,
  )
    .then((result) => {
      completeDownloadJob(jobId, result);
    })
    .catch((err) => {
      if (signal?.aborted) {
        return;
      }
      const message = err instanceof Error ? err.message : "Не вдалося створити PDF";
      failDownloadJob(jobId, message);
    });

  return jobId;
}
