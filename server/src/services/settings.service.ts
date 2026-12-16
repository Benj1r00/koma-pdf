import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { getAppSetting, setAppSetting } from "../db/database.js";
import type { AppSettings, ClearCacheResult } from "../types/manga.js";
import { BROWSER_PROFILE_DIR, withPersistentContext } from "./browser.service.js";
import {
  APP_DATA_DIR,
  getConfiguredLibraryFolder,
  scanDirectorySize,
  updateLibraryFolder,
} from "./stats.service.js";

const AUTO_CHECK_UPDATES_KEY = "auto_check_updates";

const CLEARABLE_CACHE_DIRS = [
  path.join(BROWSER_PROFILE_DIR, "Default", "Cache"),
  path.join(BROWSER_PROFILE_DIR, "Default", "Code Cache"),
  path.join(BROWSER_PROFILE_DIR, "Default", "Service Worker"),
  path.join(BROWSER_PROFILE_DIR, "Default", "GPUCache"),
  path.join(BROWSER_PROFILE_DIR, "Default", "DawnWebGPUCache"),
  path.join(BROWSER_PROFILE_DIR, "Default", "DawnGraphiteCache"),
  path.join(APP_DATA_DIR, "app-window-profile", "component_crx_cache"),
  path.join(APP_DATA_DIR, "app-window-profile", "ProvenanceData"),
  path.join(APP_DATA_DIR, "app-window-profile", "Edge Entity Extraction"),
  path.join(APP_DATA_DIR, "app-window-profile", "Edge Wallet"),
  path.join(APP_DATA_DIR, "app-window-profile", "Subresource Filter"),
  path.join(APP_DATA_DIR, "app-window-profile", "Edge Shopping"),
  path.join(APP_DATA_DIR, "app-window-profile", "Speech Recognition"),
  path.join(APP_DATA_DIR, "app-window-profile", "Default", "Cache"),
  path.join(APP_DATA_DIR, "app-window-profile", "Default", "Code Cache"),
  path.join(APP_DATA_DIR, "test-headless-check"),
];

export const getAutoCheckUpdates = (): boolean => {
  const value = getAppSetting(AUTO_CHECK_UPDATES_KEY);
  return value === null ? true : value === "true";
};

const computeClearableCacheBytes = async (): Promise<number> => {
  const sizes = await Promise.all(
    CLEARABLE_CACHE_DIRS.map((dir) => scanDirectorySize(dir, { maxDepth: 8 })),
  );
  return sizes.reduce((sum, item) => sum + item.bytes, 0);
};

export async function getAppSettings(): Promise<AppSettings> {
  const libraryFolder = getConfiguredLibraryFolder();
  const libraryFolderExists =
    fs.existsSync(libraryFolder) && fs.statSync(libraryFolder).isDirectory();

  const [cacheBytes, appDataScan] = await Promise.all([
    computeClearableCacheBytes(),
    scanDirectorySize(APP_DATA_DIR, { maxDepth: 8 }),
  ]);

  const hasAuthProfile =
    fs.existsSync(path.join(BROWSER_PROFILE_DIR, "Default", "Local Storage")) ||
    fs.existsSync(path.join(BROWSER_PROFILE_DIR, "Default", "Network", "Cookies")) ||
    fs.existsSync(path.join(BROWSER_PROFILE_DIR, "Default", "Cookies"));

  return {
    libraryFolder,
    libraryFolderExists,
    autoCheckUpdates: getAutoCheckUpdates(),
    cacheBytes,
    appDataBytes: appDataScan.bytes,
    hasAuthProfile,
  };
}

export async function updateAppSettings(updates: {
  autoCheckUpdates?: boolean;
  libraryFolder?: string;
  resetLibraryFolder?: boolean;
}): Promise<AppSettings> {
  if (updates.autoCheckUpdates !== undefined) {
    setAppSetting(AUTO_CHECK_UPDATES_KEY, updates.autoCheckUpdates ? "true" : "false");
  }

  if (updates.resetLibraryFolder) {
    await updateLibraryFolder(null);
  } else if (updates.libraryFolder !== undefined) {
    await updateLibraryFolder(updates.libraryFolder);
  }

  return getAppSettings();
}

export async function clearBrowserCaches(): Promise<ClearCacheResult> {
  const beforeBytes = await computeClearableCacheBytes();

  await Promise.all(
    CLEARABLE_CACHE_DIRS.map((dir) =>
      fsp.rm(dir, { recursive: true, force: true }).catch(() => {}),
    ),
  );

  const afterBytes = await computeClearableCacheBytes();
  const freedBytes = Math.max(0, beforeBytes - afterBytes);
  const settings = await getAppSettings();

  return { freedBytes, settings };
}

export async function openMangaLibLoginWindow(): Promise<AppSettings> {
  await withPersistentContext(
    async (context) => {
      const existingPages = context.pages();
      const page = existingPages[0] ?? (await context.newPage());
      await page.goto("https://mangalib.me/", { waitUntil: "domcontentloaded" });

      await new Promise<void>((resolve) => {
        context.on("close", () => resolve());
      });
    },
    { headless: false },
  );

  return getAppSettings();
}
