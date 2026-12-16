import type {
  AppSettings,
  ArchiveStats,
  ClearCacheResult,
  GroupMutationResult,
  MangaGroup,
  MangaListItem,
  MangaRecord,
  MangaWithChapters,
  UpdateCheckResult,
} from "../types/manga.ts";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://localhost:3000/api" : "/api");

const extractErrorMessage = async (response: Response): Promise<string> => {
  try {
    const data = (await response.json()) as { error?: string };
    if (data.error) {
      return data.error;
    }
  } catch {
    // Ігноруємо не-JSON тіло відповіді
  }
  return `Помилка запиту (${response.status})`;
};

export async function parseMangaUrl(url: string): Promise<MangaWithChapters> {
  const response = await fetch(`${API_BASE_URL}/manga/parse`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ url }),
  });

  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }

  return (await response.json()) as MangaWithChapters;
}

export async function fetchSavedMangas(): Promise<MangaListItem[]> {
  const response = await fetch(`${API_BASE_URL}/manga`);
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
  return (await response.json()) as MangaListItem[];
}

export async function fetchMangaDetails(mangaId: number): Promise<MangaWithChapters> {
  const response = await fetch(`${API_BASE_URL}/manga/${mangaId}`);
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
  return (await response.json()) as MangaWithChapters;
}

export async function deleteManga(
  mangaId: number,
): Promise<{ deletedId: number; mangas: MangaListItem[]; groups: MangaGroup[] }> {
  const response = await fetch(`${API_BASE_URL}/manga/${mangaId}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
  return (await response.json()) as {
    deletedId: number;
    mangas: MangaListItem[];
    groups: MangaGroup[];
  };
}

export async function checkMangaUpdates(): Promise<UpdateCheckResult> {
  const response = await fetch(`${API_BASE_URL}/manga/check-updates`, {
    method: "POST",
  });
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
  return (await response.json()) as UpdateCheckResult;
}

export async function acknowledgeMangaUpdates(
  mangaId: number,
): Promise<{ acknowledgedId: number }> {
  const response = await fetch(`${API_BASE_URL}/manga/${mangaId}/seen`, {
    method: "POST",
  });
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
  return (await response.json()) as { acknowledgedId: number };
}

export async function updateMangaRating(
  mangaId: number,
  rating: number | null,
): Promise<{ manga: MangaRecord; mangas: MangaListItem[]; groups: MangaGroup[] }> {
  const response = await fetch(`${API_BASE_URL}/manga/${mangaId}/rating`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ rating }),
  });
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
  return (await response.json()) as {
    manga: MangaRecord;
    mangas: MangaListItem[];
    groups: MangaGroup[];
  };
}

export async function fetchGroups(): Promise<MangaGroup[]> {
  const response = await fetch(`${API_BASE_URL}/groups`);
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
  return (await response.json()) as MangaGroup[];
}

export async function createGroup(
  title: string,
  mangaIds: number[],
): Promise<GroupMutationResult> {
  const response = await fetch(`${API_BASE_URL}/groups`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ title, mangaIds }),
  });
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
  return (await response.json()) as GroupMutationResult;
}

export async function updateGroup(
  groupId: number,
  payload: { title?: string; mangaIds?: number[] },
): Promise<GroupMutationResult> {
  const response = await fetch(`${API_BASE_URL}/groups/${groupId}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
  return (await response.json()) as GroupMutationResult;
}

export async function deleteGroup(
  groupId: number,
): Promise<{ deletedGroupId: number; groups: MangaGroup[]; mangas: MangaListItem[] }> {
  const response = await fetch(`${API_BASE_URL}/groups/${groupId}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
  return (await response.json()) as {
    deletedGroupId: number;
    groups: MangaGroup[];
    mangas: MangaListItem[];
  };
}

export async function updateGroupRating(
  groupId: number,
  rating: number | null,
): Promise<GroupMutationResult> {
  const response = await fetch(`${API_BASE_URL}/groups/${groupId}/rating`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ rating }),
  });
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
  return (await response.json()) as GroupMutationResult;
}

export async function fetchArchiveStats(): Promise<ArchiveStats> {
  const response = await fetch(`${API_BASE_URL}/stats`);
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
  return (await response.json()) as ArchiveStats;
}

export async function updateLibraryFolder(
  payload: { folderPath: string } | { resetToDefault: true },
): Promise<ArchiveStats> {
  const response = await fetch(`${API_BASE_URL}/stats/library-folder`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
  return (await response.json()) as ArchiveStats;
}

export async function fetchAppSettings(): Promise<AppSettings> {
  const response = await fetch(`${API_BASE_URL}/settings`);
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
  return (await response.json()) as AppSettings;
}

export async function patchAppSettings(payload: {
  autoCheckUpdates?: boolean;
  libraryFolder?: string;
  resetLibraryFolder?: boolean;
}): Promise<AppSettings> {
  const response = await fetch(`${API_BASE_URL}/settings`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
  return (await response.json()) as AppSettings;
}

export async function clearBrowserCache(): Promise<ClearCacheResult> {
  const response = await fetch(`${API_BASE_URL}/settings/clear-cache`, {
    method: "POST",
  });
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
  return (await response.json()) as ClearCacheResult;
}

export async function launchLoginBrowser(): Promise<AppSettings> {
  const response = await fetch(`${API_BASE_URL}/settings/login-browser`, {
    method: "POST",
  });
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
  return (await response.json()) as AppSettings;
}

export function getMangaCoverUrl(mangaId: number): string {
  return `${API_BASE_URL}/manga/${mangaId}/cover`;
}

const parseFilenameFromHeader = (headerValue: string | null): string => {
  if (!headerValue) {
    return "manga.pdf";
  }

  const utf8Match = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(headerValue);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      // Переходимо до стандартного filename
    }
  }

  const asciiMatch = /filename\s*=\s*"?([^";]+)"?/i.exec(headerValue);
  return asciiMatch?.[1]?.trim() || "manga.pdf";
};

export type DownloadStage =
  | "preparing"
  | "parsing"
  | "downloading"
  | "building_pdf"
  | "done"
  | "cancelled"
  | "error";

export class DownloadCancelledError extends Error {
  constructor(message = "Завантаження скасовано") {
    super(message);
    this.name = "DownloadCancelledError";
  }
}

export interface DownloadProgressSnapshot {
  jobId: string;
  stage: DownloadStage;
  progress: number;
  current: number;
  total: number;
  message: string;
  filename: string | null;
  savedPath: string | null;
  error: string | null;
}

export async function downloadChaptersPdf(
  mangaId: number,
  chapterIds: number[],
  mode: "volumes" | "chapters" = "chapters",
): Promise<{ blob: Blob; filename: string }> {
  const response = await fetch(`${API_BASE_URL}/manga/${mangaId}/download`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ chapterIds, mode }),
  });

  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }

  const blob = await response.blob();
  const filename = parseFilenameFromHeader(response.headers.get("Content-Disposition"));

  return { blob, filename };
}

export async function cancelDownloadJob(jobId: string): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/manga/download-jobs/${jobId}/cancel`, {
    method: "POST",
  });
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
}

export async function downloadChaptersPdfWithProgress(
  mangaId: number,
  chapterIds: number[],
  mode: "volumes" | "chapters",
  onProgress: (snapshot: DownloadProgressSnapshot) => void,
  onJobCreated?: (jobId: string) => void,
): Promise<{ jobId: string; filename: string; savedPath: string }> {
  const startRes = await fetch(`${API_BASE_URL}/manga/${mangaId}/download-jobs`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ chapterIds, mode }),
  });

  if (!startRes.ok) {
    throw new Error(await extractErrorMessage(startRes));
  }

  const { jobId } = (await startRes.json()) as { jobId: string };
  onJobCreated?.(jobId);

  const finalSnapshot = await new Promise<DownloadProgressSnapshot>((resolve, reject) => {
    const eventSource = new EventSource(
      `${API_BASE_URL}/manga/download-jobs/${jobId}/events`,
    );

    eventSource.onmessage = (event) => {
      try {
        const snapshot = JSON.parse(event.data as string) as DownloadProgressSnapshot;
        onProgress(snapshot);

        if (snapshot.stage === "done") {
          eventSource.close();
          resolve(snapshot);
        } else if (snapshot.stage === "cancelled") {
          eventSource.close();
          reject(new DownloadCancelledError(snapshot.message));
        } else if (snapshot.stage === "error") {
          eventSource.close();
          reject(new Error(snapshot.error || "Не вдалося створити PDF"));
        }
      } catch {
        eventSource.close();
        reject(new Error("Помилка обробки прогресу завантаження"));
      }
    };

    eventSource.onerror = () => {
      eventSource.close();
      reject(new Error("Втрачено з'єднання під час відстеження прогресу"));
    };
  });

  return {
    jobId,
    filename: finalSnapshot.filename || "manga.pdf",
    savedPath: finalSnapshot.savedPath || "",
  };
}

export async function downloadJobFileViaBrowser(jobId: string): Promise<void> {
  const fileRes = await fetch(`${API_BASE_URL}/manga/download-jobs/${jobId}/file`);
  if (!fileRes.ok) {
    throw new Error(await extractErrorMessage(fileRes));
  }

  const blob = await fileRes.blob();
  const filename = parseFilenameFromHeader(fileRes.headers.get("Content-Disposition"));
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function openLibraryFolder(filePath?: string): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/manga/open-folder`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(filePath ? { filePath } : {}),
  });
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
}
