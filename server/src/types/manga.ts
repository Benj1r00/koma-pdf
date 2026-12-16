export interface MangaRecord {
  id: number;
  slug: string;
  url: string;
  title: string;
  coverUrl: string | null;
  createdAt: string;
  newVolumesCount: number;
  newChaptersCount: number;
  lastCheckedAt: string | null;
  rating: number | null;
  ratedAt: string | null;
  groupId: number | null;
  groupOrder: number;
  chaptersCount: number;
  convertedChaptersCount: number;
  isCompleted: boolean;
}

export type MangaListItem = MangaRecord;

export interface MangaGroup {
  id: number;
  title: string;
  rating: number | null;
  ratedAt: string | null;
  createdAt: string;
  chaptersCount: number;
  convertedChaptersCount: number;
  isCompleted: boolean;
  hasUpdates: boolean;
  mangas: MangaListItem[];
}

export interface ChapterInfo {
  id: number;
  externalId: string;
  volume: string;
  number: string;
  name: string | null;
  url: string;
  sortOrder: number;
  pagesCached: boolean;
  convertedToPdf: boolean;
}

export interface ParsedChapter {
  externalId: string;
  volume: string;
  number: string;
  name: string | null;
  url: string;
}

export interface ParsedMangaResult {
  slug: string;
  url: string;
  title: string;
  coverUrl: string | null;
  chapters: ParsedChapter[];
}

export interface MangaWithChapters {
  manga: MangaRecord;
  chapters: ChapterInfo[];
}

export interface UpdateCheckResult {
  checkedCount: number;
  updatedMangaIds: number[];
  mangas: MangaListItem[];
  groups: MangaGroup[];
}

export interface RatingDistributionItem {
  score: number;
  count: number;
}

export interface ArchiveStats {
  convertedChaptersCount: number;
  convertedVolumesCount: number;
  averageRating: number | null;
  ratedCount: number;
  ratingDistribution: RatingDistributionItem[];
  libraryFolder: string;
  libraryFolderExists: boolean;
  pdfFilesCount: number;
  pdfBytes: number;
  appDataBytes: number;
  totalBytes: number;
}

export interface AppSettings {
  libraryFolder: string;
  libraryFolderExists: boolean;
  autoCheckUpdates: boolean;
  cacheBytes: number;
  appDataBytes: number;
  hasAuthProfile: boolean;
}

export interface ClearCacheResult {
  freedBytes: number;
  settings: AppSettings;
}

export interface HttpError extends Error {
  status?: number;
}
