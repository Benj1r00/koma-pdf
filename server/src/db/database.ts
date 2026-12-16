import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  ChapterInfo,
  MangaGroup,
  MangaListItem,
  MangaRecord,
  MangaWithChapters,
  ParsedMangaResult,
} from "../types/manga.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, "../../data");
fs.mkdirSync(dataDir, { recursive: true });

const dbPath = path.join(dataDir, "manga.db");
export const db = new Database(dbPath);

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS manga_groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    rating INTEGER,
    rated_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS mangas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    url TEXT NOT NULL,
    title TEXT NOT NULL,
    cover_url TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    new_volumes_count INTEGER NOT NULL DEFAULT 0,
    new_chapters_count INTEGER NOT NULL DEFAULT 0,
    last_checked_at TEXT,
    rating INTEGER,
    rated_at TEXT,
    group_id INTEGER REFERENCES manga_groups(id) ON DELETE SET NULL,
    group_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS chapters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    manga_id INTEGER NOT NULL,
    external_id TEXT NOT NULL,
    volume TEXT NOT NULL,
    number TEXT NOT NULL,
    name TEXT,
    url TEXT NOT NULL,
    sort_order INTEGER NOT NULL,
    converted_to_pdf INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (manga_id) REFERENCES mangas(id) ON DELETE CASCADE,
    UNIQUE(manga_id, external_id)
  );

  CREATE TABLE IF NOT EXISTS chapter_pages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chapter_id INTEGER NOT NULL,
    page_number INTEGER NOT NULL,
    image_url TEXT NOT NULL,
    FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE CASCADE,
    UNIQUE(chapter_id, page_number)
  );

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

const mangaColumns = db.prepare(`PRAGMA table_info(mangas)`).all() as Array<{ name: string }>;
if (!mangaColumns.some((col) => col.name === "new_volumes_count")) {
  db.exec(`ALTER TABLE mangas ADD COLUMN new_volumes_count INTEGER NOT NULL DEFAULT 0`);
}
if (!mangaColumns.some((col) => col.name === "new_chapters_count")) {
  db.exec(`ALTER TABLE mangas ADD COLUMN new_chapters_count INTEGER NOT NULL DEFAULT 0`);
}
if (!mangaColumns.some((col) => col.name === "last_checked_at")) {
  db.exec(`ALTER TABLE mangas ADD COLUMN last_checked_at TEXT`);
}
if (!mangaColumns.some((col) => col.name === "rating")) {
  db.exec(`ALTER TABLE mangas ADD COLUMN rating INTEGER`);
}
if (!mangaColumns.some((col) => col.name === "rated_at")) {
  db.exec(`ALTER TABLE mangas ADD COLUMN rated_at TEXT`);
}
if (!mangaColumns.some((col) => col.name === "group_id")) {
  db.exec(`ALTER TABLE mangas ADD COLUMN group_id INTEGER REFERENCES manga_groups(id) ON DELETE SET NULL`);
}
if (!mangaColumns.some((col) => col.name === "group_order")) {
  db.exec(`ALTER TABLE mangas ADD COLUMN group_order INTEGER NOT NULL DEFAULT 0`);
}

const chapterColumns = db.prepare(`PRAGMA table_info(chapters)`).all() as Array<{ name: string }>;
if (!chapterColumns.some((col) => col.name === "converted_to_pdf")) {
  db.exec(`ALTER TABLE chapters ADD COLUMN converted_to_pdf INTEGER NOT NULL DEFAULT 0`);
}

interface MangaRow {
  id: number;
  slug: string;
  url: string;
  title: string;
  cover_url: string | null;
  created_at: string;
  new_volumes_count: number;
  new_chapters_count: number;
  last_checked_at: string | null;
  rating: number | null;
  rated_at: string | null;
  group_id: number | null;
  group_order: number;
  chapters_count: number;
  converted_chapters_count: number;
}

interface GroupRow {
  id: number;
  title: string;
  rating: number | null;
  rated_at: string | null;
  created_at: string;
}

interface ChapterRow {
  id: number;
  external_id: string;
  volume: string;
  number: string;
  name: string | null;
  url: string;
  sort_order: number;
  pages_count: number;
  converted_to_pdf: number;
}

interface PageRow {
  image_url: string;
}

const mapMangaRow = (row: MangaRow): MangaRecord => {
  const chaptersCount = row.chapters_count ?? 0;
  const convertedChaptersCount = row.converted_chapters_count ?? 0;
  return {
    id: row.id,
    slug: row.slug,
    url: row.url,
    title: row.title,
    coverUrl: row.cover_url,
    createdAt: row.created_at,
    newVolumesCount: row.new_volumes_count,
    newChaptersCount: row.new_chapters_count,
    lastCheckedAt: row.last_checked_at,
    rating: row.rating,
    ratedAt: row.rated_at,
    groupId: row.group_id ?? null,
    groupOrder: row.group_order ?? 0,
    chaptersCount,
    convertedChaptersCount,
    isCompleted: chaptersCount > 0 && convertedChaptersCount === chaptersCount,
  };
};

const mapChapterRow = (row: ChapterRow): ChapterInfo => ({
  id: row.id,
  externalId: row.external_id,
  volume: row.volume,
  number: row.number,
  name: row.name,
  url: row.url,
  sortOrder: row.sort_order,
  pagesCached: row.pages_count > 0,
  convertedToPdf: row.converted_to_pdf === 1,
});

export const upsertMangaWithChapters = (parsed: ParsedMangaResult): MangaWithChapters => {
  const upsertMangaStmt = db.prepare(`
    INSERT INTO mangas (slug, url, title, cover_url)
    VALUES (@slug, @url, @title, @coverUrl)
    ON CONFLICT(slug) DO UPDATE SET
      url = excluded.url,
      title = excluded.title,
      cover_url = COALESCE(excluded.cover_url, mangas.cover_url)
  `);

  const selectMangaBySlugStmt = db.prepare<[string], { id: number }>(
    `SELECT id FROM mangas WHERE slug = ?`,
  );

  const upsertChapterStmt = db.prepare(`
    INSERT INTO chapters (manga_id, external_id, volume, number, name, url, sort_order)
    VALUES (@mangaId, @externalId, @volume, @number, @name, @url, @sortOrder)
    ON CONFLICT(manga_id, external_id) DO UPDATE SET
      volume = excluded.volume,
      number = excluded.number,
      name = excluded.name,
      url = excluded.url,
      sort_order = excluded.sort_order
  `);

  const mangaId = db.transaction(() => {
    upsertMangaStmt.run({
      slug: parsed.slug,
      url: parsed.url,
      title: parsed.title,
      coverUrl: parsed.coverUrl,
    });

    const mangaRow = selectMangaBySlugStmt.get(parsed.slug);
    if (!mangaRow) {
      throw new Error("Не вдалося зберегти мангу в базу даних");
    }

    parsed.chapters.forEach((chapter, index) => {
      upsertChapterStmt.run({
        mangaId: mangaRow.id,
        externalId: chapter.externalId,
        volume: chapter.volume,
        number: chapter.number,
        name: chapter.name,
        url: chapter.url,
        sortOrder: index,
      });
    });

    return mangaRow.id;
  })();

  const result = getMangaWithChaptersById(mangaId);
  if (!result) {
    throw new Error("Не вдалося прочитати збережену мангу з бази даних");
  }
  return result;
};

export const getAllMangas = (): MangaListItem[] => {
  const rows = db
    .prepare<[], MangaRow>(
      `
      SELECT
        m.id,
        m.slug,
        m.url,
        m.title,
        m.cover_url,
        m.created_at,
        m.new_volumes_count,
        m.new_chapters_count,
        m.last_checked_at,
        m.rating,
        m.rated_at,
        m.group_id,
        m.group_order,
        COUNT(c.id) AS chapters_count,
        COALESCE(SUM(CASE WHEN c.converted_to_pdf = 1 THEN 1 ELSE 0 END), 0) AS converted_chapters_count
      FROM mangas m
      LEFT JOIN chapters c ON c.manga_id = m.id
      GROUP BY m.id
      ORDER BY m.id DESC
    `,
    )
    .all();

  return rows.map(mapMangaRow);
};

export const getMangaWithChaptersById = (mangaId: number): MangaWithChapters | null => {
  const mangaRow = db
    .prepare<[number], MangaRow>(
      `
      SELECT
        m.id,
        m.slug,
        m.url,
        m.title,
        m.cover_url,
        m.created_at,
        m.new_volumes_count,
        m.new_chapters_count,
        m.last_checked_at,
        m.rating,
        m.rated_at,
        m.group_id,
        m.group_order,
        COUNT(c.id) AS chapters_count,
        COALESCE(SUM(CASE WHEN c.converted_to_pdf = 1 THEN 1 ELSE 0 END), 0) AS converted_chapters_count
      FROM mangas m
      LEFT JOIN chapters c ON c.manga_id = m.id
      WHERE m.id = ?
      GROUP BY m.id
    `,
    )
    .get(mangaId);

  if (!mangaRow) {
    return null;
  }

  const chapterRows = db
    .prepare<[number], ChapterRow>(
      `
      SELECT
        c.id,
        c.external_id,
        c.volume,
        c.number,
        c.name,
        c.url,
        c.sort_order,
        c.converted_to_pdf,
        COUNT(p.id) AS pages_count
      FROM chapters c
      LEFT JOIN chapter_pages p ON p.chapter_id = c.id
      WHERE c.manga_id = ?
      GROUP BY c.id
      ORDER BY c.sort_order ASC
    `,
    )
    .all(mangaId);

  return {
    manga: mapMangaRow(mangaRow),
    chapters: chapterRows.map(mapChapterRow),
  };
};

export const getSelectedChapters = (mangaId: number, chapterIds: number[]): ChapterInfo[] => {
  if (chapterIds.length === 0) {
    return [];
  }

  const placeholders = chapterIds.map(() => "?").join(", ");
  const rows = db
    .prepare<number[], ChapterRow>(
      `
      SELECT
        c.id,
        c.external_id,
        c.volume,
        c.number,
        c.name,
        c.url,
        c.sort_order,
        c.converted_to_pdf,
        COUNT(p.id) AS pages_count
      FROM chapters c
      LEFT JOIN chapter_pages p ON p.chapter_id = c.id
      WHERE c.manga_id = ? AND c.id IN (${placeholders})
      GROUP BY c.id
      ORDER BY c.sort_order ASC
    `,
    )
    .all(mangaId, ...chapterIds);

  return rows.map(mapChapterRow);
};

export const getChapterPageUrls = (chapterId: number): string[] => {
  const rows = db
    .prepare<[number], PageRow>(
      `SELECT image_url FROM chapter_pages WHERE chapter_id = ? ORDER BY page_number ASC`,
    )
    .all(chapterId);

  return rows.map((row) => row.image_url);
};

export const saveChapterPageUrls = (chapterId: number, imageUrls: string[]): void => {
  const deleteStmt = db.prepare(`DELETE FROM chapter_pages WHERE chapter_id = ?`);
  const insertStmt = db.prepare(
    `INSERT INTO chapter_pages (chapter_id, page_number, image_url) VALUES (?, ?, ?)`,
  );

  db.transaction(() => {
    deleteStmt.run(chapterId);
    imageUrls.forEach((imageUrl, index) => {
      insertStmt.run(chapterId, index + 1, imageUrl);
    });
  })();
};

export const markChaptersConverted = (chapterIds: number[]): void => {
  if (chapterIds.length === 0) {
    return;
  }

  const placeholders = chapterIds.map(() => "?").join(", ");
  db.prepare(`UPDATE chapters SET converted_to_pdf = 1 WHERE id IN (${placeholders})`).run(
    ...chapterIds,
  );
};

export const getMangaChapterSnapshots = (
  mangaId: number,
): { externalIds: Set<string>; volumes: Set<string> } => {
  const rows = db
    .prepare<[number], { external_id: string; volume: string }>(
      `SELECT external_id, volume FROM chapters WHERE manga_id = ?`,
    )
    .all(mangaId);

  return {
    externalIds: new Set(rows.map((r) => r.external_id)),
    volumes: new Set(rows.map((r) => r.volume)),
  };
};

export const recordMangaUpdateStats = (
  mangaId: number,
  addedVolumes: number,
  addedChapters: number,
): void => {
  db.prepare(
    `
    UPDATE mangas
    SET
      new_volumes_count = new_volumes_count + ?,
      new_chapters_count = new_chapters_count + ?,
      last_checked_at = datetime('now')
    WHERE id = ?
  `,
  ).run(addedVolumes, addedChapters, mangaId);
};

export const touchMangaCheckedAt = (mangaId: number): void => {
  db.prepare(`UPDATE mangas SET last_checked_at = datetime('now') WHERE id = ?`).run(mangaId);
};

export const clearMangaUpdateBadges = (mangaId: number): boolean => {
  const result = db
    .prepare(`UPDATE mangas SET new_volumes_count = 0, new_chapters_count = 0 WHERE id = ?`)
    .run(mangaId);
  return result.changes > 0;
};

export const updateMangaRating = (mangaId: number, rating: number | null): void => {
  if (rating === null) {
    db.prepare(`UPDATE mangas SET rating = NULL, rated_at = NULL WHERE id = ?`).run(mangaId);
  } else {
    db.prepare(`UPDATE mangas SET rating = ?, rated_at = datetime('now') WHERE id = ?`).run(
      rating,
      mangaId,
    );
  }
};

export const compactMangaIds = (): void => {
  const rows = db
    .prepare<[], { id: number }>(`SELECT id FROM mangas ORDER BY id ASC`)
    .all();

  if (rows.length === 0) {
    db.prepare(
      `DELETE FROM sqlite_sequence WHERE name IN ('mangas', 'chapters', 'chapter_pages')`,
    ).run();
    return;
  }

  const needsCompact = rows.some((row, index) => row.id !== index + 1);
  const maxId = rows.length;

  if (!needsCompact) {
    db.prepare(`UPDATE sqlite_sequence SET seq = ? WHERE name = 'mangas'`).run(maxId);
    return;
  }

  db.pragma("foreign_keys = OFF");
  try {
    db.transaction(() => {
      const updateMangaId = db.prepare(`UPDATE mangas SET id = ? WHERE id = ?`);
      const updateChapterMangaId = db.prepare(
        `UPDATE chapters SET manga_id = ? WHERE manga_id = ?`,
      );

      rows.forEach((row, index) => {
        const tempId = -(index + 1);
        updateChapterMangaId.run(tempId, row.id);
        updateMangaId.run(tempId, row.id);
      });

      rows.forEach((_row, index) => {
        const tempId = -(index + 1);
        const newId = index + 1;
        updateChapterMangaId.run(newId, tempId);
        updateMangaId.run(newId, tempId);
      });

      db.prepare(`UPDATE sqlite_sequence SET seq = ? WHERE name = 'mangas'`).run(maxId);
    })();
  } finally {
    db.pragma("foreign_keys = ON");
  }
};

compactMangaIds();

export const deleteMangaById = (mangaId: number): boolean => {
  const result = db.prepare(`DELETE FROM mangas WHERE id = ?`).run(mangaId);
  if (result.changes > 0) {
    db.prepare(
      `DELETE FROM manga_groups WHERE id NOT IN (SELECT DISTINCT group_id FROM mangas WHERE group_id IS NOT NULL)`,
    ).run();
    compactMangaIds();
    return true;
  }
  return false;
};

const buildMangaGroup = (row: GroupRow, allMangas: MangaListItem[]): MangaGroup => {
  const groupMangas = allMangas
    .filter((manga) => manga.groupId === row.id)
    .sort((a, b) => a.groupOrder - b.groupOrder || a.id - b.id);

  const chaptersCount = groupMangas.reduce((sum, item) => sum + item.chaptersCount, 0);
  const convertedChaptersCount = groupMangas.reduce(
    (sum, item) => sum + item.convertedChaptersCount,
    0,
  );
  const isCompleted =
    groupMangas.length > 0 && groupMangas.every((item) => item.isCompleted);
  const hasUpdates = groupMangas.some(
    (item) => item.newVolumesCount > 0 || item.newChaptersCount > 0,
  );

  return {
    id: row.id,
    title: row.title,
    rating: row.rating,
    ratedAt: row.rated_at,
    createdAt: row.created_at,
    chaptersCount,
    convertedChaptersCount,
    isCompleted,
    hasUpdates,
    mangas: groupMangas,
  };
};

export const getAllGroups = (): MangaGroup[] => {
  const groupRows = db
    .prepare<[], GroupRow>(
      `SELECT id, title, rating, rated_at, created_at FROM manga_groups ORDER BY id DESC`,
    )
    .all();

  if (groupRows.length === 0) {
    return [];
  }

  const allMangas = getAllMangas();
  return groupRows.map((row) => buildMangaGroup(row, allMangas));
};

export const getGroupById = (groupId: number): MangaGroup | null => {
  const row = db
    .prepare<[number], GroupRow>(
      `SELECT id, title, rating, rated_at, created_at FROM manga_groups WHERE id = ?`,
    )
    .get(groupId);

  if (!row) {
    return null;
  }

  return buildMangaGroup(row, getAllMangas());
};

export const createMangaGroup = (title: string, mangaIds: number[]): MangaGroup => {
  const groupId = db.transaction(() => {
    const info = db
      .prepare(`INSERT INTO manga_groups (title) VALUES (?)`)
      .run(title);
    const createdId = Number(info.lastInsertRowid);

    const assignStmt = db.prepare(
      `UPDATE mangas SET group_id = ?, group_order = ? WHERE id = ?`,
    );
    mangaIds.forEach((mangaId, index) => {
      assignStmt.run(createdId, index, mangaId);
    });

    return createdId;
  })();

  const group = getGroupById(groupId);
  if (!group) {
    throw new Error("Не вдалося створити групу");
  }
  return group;
};

export const updateMangaGroup = (
  groupId: number,
  updates: { title?: string; mangaIds?: number[] },
): MangaGroup | null => {
  const existing = db
    .prepare<[number], { id: number }>(`SELECT id FROM manga_groups WHERE id = ?`)
    .get(groupId);

  if (!existing) {
    return null;
  }

  db.transaction(() => {
    if (updates.title !== undefined) {
      db.prepare(`UPDATE manga_groups SET title = ? WHERE id = ?`).run(
        updates.title,
        groupId,
      );
    }

    if (updates.mangaIds !== undefined) {
      db.prepare(`UPDATE mangas SET group_id = NULL, group_order = 0 WHERE group_id = ?`).run(
        groupId,
      );

      const assignStmt = db.prepare(
        `UPDATE mangas SET group_id = ?, group_order = ? WHERE id = ?`,
      );
      updates.mangaIds.forEach((mangaId, index) => {
        assignStmt.run(groupId, index, mangaId);
      });
    }
  })();

  return getGroupById(groupId);
};

export const deleteGroupById = (groupId: number): boolean => {
  const result = db.transaction(() => {
    db.prepare(`UPDATE mangas SET group_id = NULL, group_order = 0 WHERE group_id = ?`).run(
      groupId,
    );
    return db.prepare(`DELETE FROM manga_groups WHERE id = ?`).run(groupId);
  })();

  return result.changes > 0;
};

export const updateGroupRating = (groupId: number, rating: number | null): void => {
  if (rating === null) {
    db.prepare(`UPDATE manga_groups SET rating = NULL, rated_at = NULL WHERE id = ?`).run(
      groupId,
    );
  } else {
    db.prepare(
      `UPDATE manga_groups SET rating = ?, rated_at = datetime('now') WHERE id = ?`,
    ).run(rating, groupId);
  }
};

export const getAppSetting = (key: string): string | null => {
  const row = db
    .prepare<[string], { value: string }>(`SELECT value FROM app_settings WHERE key = ?`)
    .get(key);
  return row?.value ?? null;
};

export const setAppSetting = (key: string, value: string): void => {
  db.prepare(
    `
    INSERT INTO app_settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `,
  ).run(key, value);
};

export const getConvertedArchiveCounts = (): {
  convertedChaptersCount: number;
  convertedVolumesCount: number;
} => {
  const chaptersRow = db
    .prepare<[], { count: number }>(
      `SELECT COUNT(*) AS count FROM chapters WHERE converted_to_pdf = 1`,
    )
    .get();

  const volumesRow = db
    .prepare<[], { count: number }>(
      `
      SELECT COUNT(*) AS count FROM (
        SELECT manga_id, volume
        FROM chapters
        GROUP BY manga_id, volume
        HAVING COUNT(*) > 0 AND SUM(CASE WHEN converted_to_pdf = 1 THEN 1 ELSE 0 END) = COUNT(*)
      )
    `,
    )
    .get();

  return {
    convertedChaptersCount: chaptersRow?.count ?? 0,
    convertedVolumesCount: volumesRow?.count ?? 0,
  };
};
