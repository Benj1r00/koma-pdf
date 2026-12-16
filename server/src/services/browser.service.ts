import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type BrowserContext } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const BROWSER_PROFILE_DIR = path.resolve(__dirname, "../../data/browser-profile");

let browserLock: Promise<void> = Promise.resolve();

const runWithLock = async <T>(task: () => Promise<T>): Promise<T> => {
  const previous = browserLock;
  let release!: () => void;
  browserLock = new Promise<void>((resolve) => {
    release = resolve;
  });

  await previous;
  try {
    return await task();
  } finally {
    release();
  }
};

const DESKTOP_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export async function withPersistentContext<T>(
  worker: (context: BrowserContext) => Promise<T>,
  options?: { headless?: boolean },
): Promise<T> {
  return runWithLock(async () => {
    fs.mkdirSync(BROWSER_PROFILE_DIR, { recursive: true });

    const context = await chromium.launchPersistentContext(BROWSER_PROFILE_DIR, {
      channel: "chromium",
      headless: options?.headless ?? true,
      viewport: options?.headless === false ? null : { width: 1280, height: 900 },
      userAgent: DESKTOP_USER_AGENT,
      args: ["--disable-blink-features=AutomationControlled"],
    });

    try {
      return await worker(context);
    } finally {
      await context.close().catch(() => {});
    }
  });
}
