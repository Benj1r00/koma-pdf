import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  getAllGroups,
  getAllMangas,
  getAppSetting,
  getConvertedArchiveCounts,
  setAppSetting,
} from "../db/database.js";
import type { ArchiveStats, HttpError, RatingDistributionItem } from "../types/manga.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const APP_DATA_DIR = path.resolve(__dirname, "../../data");
export const LIBRARY_FOLDER_SETTING_KEY = "library_folder";
export const DEFAULT_LIBRARY_FOLDER = path.join(os.homedir(), "Downloads");

const createHttpError = (message: string, status: number): HttpError => {
  const err: HttpError = new Error(message);
  err.status = status;
  return err;
};

export const scanDirectorySize = async (
  dirPath: string,
  options?: { onlyExtension?: string; maxDepth?: number },
): Promise<{ bytes: number; filesCount: number; exists: boolean }> => {
  if (!fs.existsSync(dirPath)) {
    return { bytes: 0, filesCount: 0, exists: false };
  }

  let bytes = 0;
  let filesCount = 0;
  const maxDepth = options?.maxDepth ?? 8;
  const extFilter = options?.onlyExtension?.toLowerCase();

  const walk = async (currentDir: string, depth: number): Promise<void> => {
    if (depth > maxDepth) {
      return;
    }

    let entries: fs.Dirent[];
    try {
      entries = await fsp.readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isSymbolicLink()) {
        continue;
      }

      if (entry.isDirectory()) {
        await walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        if (extFilter && !entry.name.toLowerCase().endsWith(extFilter)) {
          continue;
        }
        try {
          const stat = await fsp.stat(fullPath);
          bytes += stat.size;
          filesCount += 1;
        } catch {
          // Пропускаємо недоступні файли
        }
      }
    }
  };

  await walk(dirPath, 0);
  return { bytes, filesCount, exists: true };
};

export const getConfiguredLibraryFolder = (): string => {
  return getAppSetting(LIBRARY_FOLDER_SETTING_KEY) || DEFAULT_LIBRARY_FOLDER;
};

export async function getArchiveStats(): Promise<ArchiveStats> {
  const { convertedChaptersCount, convertedVolumesCount } = getConvertedArchiveCounts();

  const groups = getAllGroups();
  const mangas = getAllMangas();

  const groupRatings = groups
    .map((group) => group.rating)
    .filter((rating): rating is number => rating !== null);

  const standaloneRatings = mangas
    .filter((manga) => manga.groupId === null)
    .map((manga) => manga.rating)
    .filter((rating): rating is number => rating !== null);

  const allRatings = [...groupRatings, ...standaloneRatings];
  const ratedCount = allRatings.length;
  const averageRating =
    ratedCount > 0
      ? Number((allRatings.reduce((sum, score) => sum + score, 0) / ratedCount).toFixed(1))
      : null;

  const countsByScore = new Map<number, number>();
  for (const score of allRatings) {
    countsByScore.set(score, (countsByScore.get(score) ?? 0) + 1);
  }

  const ratingDistribution: RatingDistributionItem[] = [];
  for (let score = 10; score >= 1; score--) {
    ratingDistribution.push({
      score,
      count: countsByScore.get(score) ?? 0,
    });
  }

  const libraryFolder = getConfiguredLibraryFolder();
  const [pdfScan, appDataScan] = await Promise.all([
    scanDirectorySize(libraryFolder, { onlyExtension: ".pdf", maxDepth: 4 }),
    scanDirectorySize(APP_DATA_DIR, { maxDepth: 8 }),
  ]);

  return {
    convertedChaptersCount,
    convertedVolumesCount,
    averageRating,
    ratedCount,
    ratingDistribution,
    libraryFolder,
    libraryFolderExists: pdfScan.exists,
    pdfFilesCount: pdfScan.filesCount,
    pdfBytes: pdfScan.bytes,
    appDataBytes: appDataScan.bytes,
    totalBytes: pdfScan.bytes + appDataScan.bytes,
  };
}

export async function updateLibraryFolder(
  rawPath: string | null,
): Promise<ArchiveStats> {
  const targetPath =
    rawPath === null ? DEFAULT_LIBRARY_FOLDER : path.resolve(rawPath.trim());

  let stat: fs.Stats;
  try {
    stat = await fsp.stat(targetPath);
  } catch {
    throw createHttpError(`Папку "${targetPath}" не знайдено на диску`, 400);
  }

  if (!stat.isDirectory()) {
    throw createHttpError(`"${targetPath}" не є папкою`, 400);
  }

  setAppSetting(LIBRARY_FOLDER_SETTING_KEY, targetPath);
  return getArchiveStats();
}
