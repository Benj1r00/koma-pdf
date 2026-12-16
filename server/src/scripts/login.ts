import fs from "node:fs";
import { chromium } from "playwright";
import { BROWSER_PROFILE_DIR } from "../services/browser.service.js";

const TARGET_URL = process.argv[2] || "https://mangalib.me/";

async function runLoginBrowser(): Promise<void> {
  fs.mkdirSync(BROWSER_PROFILE_DIR, { recursive: true });

  console.log(`Профіль браузера: ${BROWSER_PROFILE_DIR}`);
  console.log("Відкриваю Chromium... Увійдіть у свій акаунт і увімкніть 18+ у налаштуваннях профілю.");
  console.log("Після завершення просто закрийте вікно браузера — сесія збережеться автоматично.");

  const context = await chromium.launchPersistentContext(BROWSER_PROFILE_DIR, {
    headless: false,
    viewport: null,
  });

  const existingPages = context.pages();
  const page = existingPages[0] ?? (await context.newPage());
  await page.goto(TARGET_URL, { waitUntil: "domcontentloaded" });

  await new Promise<void>((resolve) => {
    context.on("close", () => resolve());
  });

  console.log("Вікно браузера закрито. Сесію успішно збережено!");
}

runLoginBrowser().catch((err) => {
  console.error("Не вдалося запустити Chromium для входу:", err);
  process.exit(1);
});
