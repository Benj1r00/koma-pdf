import type { BrowserContext, Page } from "playwright";
import type { ParsedChapter, ParsedMangaResult } from "../types/manga.js";
import { withPersistentContext } from "./browser.service.js";

interface MangalibChapterRaw {
  id: number | string;
  volume: number | string;
  number: number | string;
  name?: string | null;
}

interface MangalibMangaMetaRaw {
  name?: string;
  rus_name?: string;
  eng_name?: string;
  cover?: {
    default?: string;
    thumbnail?: string;
  };
}

const DEFAULT_HEADERS = {
  Referer: "https://mangalib.me/",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
};

const normalizeUrl = (rawUrl: string | null | undefined, origin: string): string | null => {
  if (!rawUrl) {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }
  try {
    return new URL(trimmed, origin).toString();
  } catch {
    return null;
  }
};

const extractMangaTarget = (
  rawUrl: string,
): { slug: string; chaptersTabUrl: string; origin: string } => {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("URL повинен починатися з http:// або https://");
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  const readIndex = segments.indexOf("read");
  const slugIndex = readIndex > 0 ? readIndex - 1 : segments.length - 1;
  const slug = segments[slugIndex];

  if (!slug) {
    throw new Error("Не вдалося визначити slug манги з URL");
  }

  const pathSegments = segments.slice(0, slugIndex + 1);
  if (readIndex !== -1 && !pathSegments.includes("manga")) {
    pathSegments.splice(slugIndex, 0, "manga");
  }

  const basePath = pathSegments.join("/");
  const chaptersUrl = new URL(`${parsed.origin}/${basePath}`);
  chaptersUrl.searchParams.set("section", "chapters");

  return {
    slug,
    origin: parsed.origin,
    chaptersTabUrl: chaptersUrl.toString(),
  };
};

const scrapeMangaMetaAndChaptersFromContext = async (
  mangaUrl: string,
  context: BrowserContext,
): Promise<ParsedMangaResult> => {
  const { slug, origin, chaptersTabUrl } = extractMangaTarget(mangaUrl);
  const page = await context.newPage();

  try {
      let metaTitle: string | null = null;
      let metaCover: string | null = null;
      let blockedStatus: number | null = null;

      page.on("response", async (res) => {
        try {
          const resUrl = res.url();
          if (resUrl.includes(`/api/manga/${slug}`)) {
            if (res.status() === 401 || res.status() === 403 || res.status() === 404) {
              blockedStatus = res.status();
              return;
            }
            if (res.status() === 200 && !resUrl.includes("/chapters")) {
              const json = (await res.json()) as { data?: MangalibMangaMetaRaw };
              const data = json.data;
              if (data) {
                metaTitle = data.rus_name || data.name || data.eng_name || null;
                metaCover = normalizeUrl(
                  data.cover?.default || data.cover?.thumbnail,
                  origin,
                );
              }
            }
          }
        } catch {
          // Ігноруємо не-JSON відповіді
        }
      });

      const chaptersResponsePromise = page.waitForResponse(
        (res) =>
          res.url().includes("/chapters") &&
          res.url().includes("/api/manga/") &&
          [200, 401, 403, 404, 429].includes(res.status()),
        { timeout: 30000 },
      );

      const removedNoticePromise = page
        .getByText(/Главы удалены/i)
        .first()
        .waitFor({ state: "visible", timeout: 30000 });

      chaptersResponsePromise.catch(() => {});
      removedNoticePromise.catch(() => {});

      await page.goto(chaptersTabUrl, { waitUntil: "domcontentloaded" });

      const raceResult = await Promise.race([
        chaptersResponsePromise.then((res) => ({ kind: "response" as const, res })),
        removedNoticePromise.then(() => ({ kind: "removed" as const })),
      ]).catch(() => ({ kind: "timeout" as const }));

      if (raceResult.kind === "removed") {
        throw new Error(
          "На сайті MangaLib глави цієї манги видалені (ліцензовано або обмежено правовласником).",
        );
      }

      if (raceResult.kind === "timeout") {
        if (blockedStatus === 401 || blockedStatus === 403 || blockedStatus === 404) {
          throw new Error(
            `Сайт повернув статус ${blockedStatus}. Для 18+ манги перевірте вхід в акаунт і налаштування 18+ через npm run login.`,
          );
        }
        const currentUrl = page.url();
        const currentTitle = await page.title().catch(() => "");
        throw new Error(
          `Не вдалося дочекатися списку глав (відкрито: ${currentUrl}${currentTitle ? ` — "${currentTitle}"` : ""}).`,
        );
      }

      const chaptersResponse = raceResult.res;

      if (chaptersResponse.status() === 429) {
        throw new Error("Сайт тимчасово обмежив кількість запитів (429). Спробуйте трохи пізніше.");
      }

      if (
        chaptersResponse.status() === 401 ||
        chaptersResponse.status() === 403 ||
        chaptersResponse.status() === 404 ||
        blockedStatus !== null
      ) {
        throw new Error(
          "Потрібна авторизація або увімкнений доступ 18+ в акаунті. Перевірте вхід через npm run login у server/.",
        );
      }

      const chaptersJson = (await chaptersResponse.json()) as { data?: MangalibChapterRaw[] };
      const rawChapters = chaptersJson.data ?? [];

      if (!metaTitle) {
        const heading = await page
          .locator("h1")
          .first()
          .textContent()
          .catch(() => null);
        const ogTitle = await page
          .locator('meta[property="og:title"]')
          .first()
          .getAttribute("content")
          .catch(() => null);
        const pageTitle = await page.title().catch(() => "");

        metaTitle = heading?.trim() || ogTitle?.trim() || pageTitle.trim() || null;
      }

      if (!metaCover) {
        const ogImage = await page
          .locator('meta[property="og:image"]')
          .first()
          .getAttribute("content")
          .catch(() => null);
        const coverImg = await page
          .locator('img[src*="cover"], img[alt*="обложк" i], img[alt*="cover" i]')
          .first()
          .getAttribute("src")
          .catch(() => null);
        metaCover = normalizeUrl(ogImage || coverImg, origin);
      }

      const chapters: ParsedChapter[] = rawChapters.map((ch) => ({
        externalId: String(ch.id),
        volume: String(ch.volume),
        number: String(ch.number),
        name: ch.name ? String(ch.name) : null,
        url: `${origin}/ru/${slug}/read/v${ch.volume}/c${ch.number}`,
      }));

      return {
        slug,
        url: chaptersTabUrl,
        title: metaTitle || slug,
        coverUrl: metaCover,
        chapters,
      };
  } finally {
    await page.close();
  }
};

export async function parseMangaMetaAndChapters(
  mangaUrl: string,
  existingContext?: BrowserContext,
): Promise<ParsedMangaResult> {
  if (existingContext) {
    return scrapeMangaMetaAndChaptersFromContext(mangaUrl, existingContext);
  }

  return withPersistentContext((context) =>
    scrapeMangaMetaAndChaptersFromContext(mangaUrl, context),
  );
}

interface MangalibChapterPageRaw {
  url?: string;
  image?: string;
}

export interface ParseChapterImagesOptions {
  existingContext?: BrowserContext;
  signal?: AbortSignal;
  retries?: number;
  onRetry?: (info: {
    attempt: number;
    maxAttempts: number;
    delayMs: number;
    reason: string;
  }) => void;
}

export class ChapterParseError extends Error {
  readonly retryable: boolean;
  readonly retryAfterMs?: number;

  constructor(
    message: string,
    options?: { retryable?: boolean; retryAfterMs?: number },
  ) {
    super(message);
    this.name = "ChapterParseError";
    this.retryable = options?.retryable ?? false;
    if (options?.retryAfterMs !== undefined) {
      this.retryAfterMs = options.retryAfterMs;
    }
  }
}

const DEFAULT_IMAGE_CDN_ORIGIN = "https://img3.cdnlibs.org";
let lastDetectedCdnOrigin = DEFAULT_IMAGE_CDN_ORIGIN;

const createAbortError = (): Error => {
  const err = new Error("Завантаження скасовано користувачем");
  err.name = "AbortError";
  return err;
};

export const sleepWithAbort = (ms: number, signal?: AbortSignal): Promise<void> => {
  if (signal?.aborted) {
    return Promise.reject(createAbortError());
  }
  if (ms <= 0) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };

    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);

    signal?.addEventListener("abort", onAbort, { once: true });
  });
};

const isChapterApiUrl = (rawUrl: string): boolean => {
  if (!rawUrl.includes("/api/manga/")) {
    return false;
  }
  try {
    const pathname = new URL(rawUrl).pathname;
    return /\/chapter\/?$/.test(pathname) || /\/chapters\/\d+\/?$/.test(pathname);
  } catch {
    return rawUrl.includes("/chapter?") || rawUrl.endsWith("/chapter");
  }
};

const parseRetryAfterMs = (headerValue: string | undefined): number | undefined => {
  if (!headerValue) {
    return undefined;
  }
  const seconds = Number(headerValue.trim());
  if (!Number.isNaN(seconds) && seconds > 0) {
    return Math.min(Math.max(seconds * 1000, 3000), 60000);
  }
  return undefined;
};

const resolveChapterPageUrl = (rawPagePath: string, cdnOrigin: string): string => {
  if (/^https?:\/\//i.test(rawPagePath)) {
    return rawPagePath;
  }
  const normalizedPath = rawPagePath.startsWith("/") ? rawPagePath : `/${rawPagePath}`;
  return `${cdnOrigin}${normalizedPath}`;
};

const extractDomFallbackImages = async (page: Page): Promise<string[]> => {
  const candidateSelector =
    'div[data-page] img, [data-page] img, main img[src*="cdnlibs"], main img[data-src]';

  await page
    .locator(candidateSelector)
    .first()
    .waitFor({ state: "attached", timeout: 5000 })
    .catch(() => {});

  const pageBlocks = page.locator("div[data-page]");
  const blocksCount = await pageBlocks.count();
  const imageUrls: string[] = [];

  if (blocksCount > 0) {
    for (let i = 0; i < blocksCount; i++) {
      const block = pageBlocks.nth(i);
      try {
        if (!(await block.isVisible())) {
          await page.keyboard.press("ArrowRight").catch(() => {});
          await block.waitFor({ state: "attached", timeout: 3000 });
        } else {
          await block.scrollIntoViewIfNeeded().catch(() => {});
        }

        const img = block.locator("img").first();
        await img.waitFor({ state: "attached", timeout: 5000 });

        const src = (await img.getAttribute("src")) || (await img.getAttribute("data-src"));
        if (src && !src.startsWith("data:")) {
          imageUrls.push(src);
        }
      } catch {
        // Продовжуємо перевірку наступних блоків, якщо окремий блок не завантажився
      }
    }

    if (imageUrls.length > 0) {
      return imageUrls;
    }
  }

  const fallbackImgs = page.locator(candidateSelector);
  const fallbackCount = await fallbackImgs.count();
  for (let i = 0; i < fallbackCount; i++) {
    const img = fallbackImgs.nth(i);
    const src =
      (await img.getAttribute("src").catch(() => null)) ||
      (await img.getAttribute("data-src").catch(() => null));

    if (
      src &&
      !src.startsWith("data:") &&
      !src.includes("/uploads/cover") &&
      !src.includes("avatar")
    ) {
      imageUrls.push(src);
    }
  }

  return Array.from(new Set(imageUrls));
};

const scrapeChapterImagesFromContext = async (
  chapterUrl: string,
  context: BrowserContext,
  signal?: AbortSignal,
): Promise<string[]> => {
  if (signal?.aborted) {
    throw createAbortError();
  }

  const page = await context.newPage();

  const onAbort = () => {
    void page.close().catch(() => {});
  };
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    let apiPages: MangalibChapterPageRaw[] | null = null;
    let apiFailure: ChapterParseError | null = null;
    let detectedCdnOrigin: string | null = null;

    let resolveApiSignal!: () => void;
    const apiSignalPromise = new Promise<void>((resolve) => {
      resolveApiSignal = resolve;
    });

    let resolveCdnSignal!: () => void;
    const cdnSignalPromise = new Promise<void>((resolve) => {
      resolveCdnSignal = resolve;
    });

    page.on("request", (req) => {
      if (detectedCdnOrigin || req.resourceType() !== "image") {
        return;
      }
      const reqUrl = req.url();
      if (
        /^https?:\/\//i.test(reqUrl) &&
        !reqUrl.includes("/uploads/cover") &&
        !reqUrl.includes("avatar") &&
        (reqUrl.includes("/manga/") || reqUrl.includes("cdnlibs"))
      ) {
        try {
          detectedCdnOrigin = new URL(reqUrl).origin;
          lastDetectedCdnOrigin = detectedCdnOrigin;
          resolveCdnSignal();
        } catch {
          // Ігноруємо некоректний URL зображення
        }
      }
    });

    page.on("response", async (res) => {
      const resUrl = res.url();
      if (!isChapterApiUrl(resUrl)) {
        return;
      }

      const status = res.status();
      if (status === 429) {
        const retryAfterMs = parseRetryAfterMs(res.headers()["retry-after"]);
        apiFailure = new ChapterParseError(
          "Сайт тимчасово обмежив частоту запитів (429).",
          retryAfterMs !== undefined
            ? { retryable: true, retryAfterMs }
            : { retryable: true },
        );
        resolveApiSignal();
        return;
      }

      if (status === 401 || status === 403) {
        apiFailure = new ChapterParseError(
          `Сайт повернув статус ${status}. Перевірте авторизацію та доступ 18+ через вкладку Налаштування (або npm run login).`,
          { retryable: false },
        );
        resolveApiSignal();
        return;
      }

      if (status === 404) {
        apiFailure = new ChapterParseError("Главу не знайдено на сайті (404).", {
          retryable: false,
        });
        resolveApiSignal();
        return;
      }

      if (status >= 500) {
        apiFailure = new ChapterParseError(
          `Тимчасова помилка сервера сайту (${status}).`,
          { retryable: true },
        );
        resolveApiSignal();
        return;
      }

      if (status === 200) {
        try {
          const json = (await res.json()) as {
            data?: { pages?: MangalibChapterPageRaw[] };
          };
          if (Array.isArray(json.data?.pages)) {
            apiPages = json.data.pages;
            resolveApiSignal();
          }
        } catch {
          // Ігноруємо пошкоджену/не-JSON відповідь
        }
      }
    });

    const removedNoticePromise = page
      .getByText(/Главы удалены|Глава удалена/i)
      .first()
      .waitFor({ state: "visible", timeout: 25000 })
      .then(() => "removed" as const)
      .catch(() => "none" as const);

    try {
      await page.goto(chapterUrl, { waitUntil: "domcontentloaded", timeout: 25000 });
    } catch (gotoErr) {
      if (signal?.aborted) {
        throw createAbortError();
      }
      const message =
        gotoErr instanceof Error
          ? gotoErr.message
          : "Не вдалося відкрити сторінку глави";
      throw new ChapterParseError(message, { retryable: true });
    }

    if (signal?.aborted) {
      throw createAbortError();
    }

    const waitOutcome = await Promise.race([
      apiSignalPromise.then(() => "api" as const),
      removedNoticePromise.then((res) => (res === "removed" ? ("removed" as const) : ("none" as const))),
      sleepWithAbort(20000, signal)
        .then(() => "timeout" as const)
        .catch(() => "aborted" as const),
    ]);

    if (signal?.aborted || waitOutcome === "aborted") {
      throw createAbortError();
    }

    if (waitOutcome === "removed") {
      throw new ChapterParseError(
        "На сайті MangaLib ця глава видалена або обмежена правовласником.",
        { retryable: false },
      );
    }

    if (apiFailure) {
      throw apiFailure;
    }

    const pagesList = apiPages as MangalibChapterPageRaw[] | null;
    if (pagesList && pagesList.length > 0) {
      const rawPaths = pagesList
        .map((item) => item.url ?? item.image)
        .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
        .map((item) => item.trim());

      if (rawPaths.length > 0) {
        const needsCdnOrigin = rawPaths.some((item) => !/^https?:\/\//i.test(item));
        if (needsCdnOrigin && !detectedCdnOrigin) {
          const domImgLocator = page
            .locator('div[data-page] img[src], main img[src*="/manga/"]')
            .first();

          await Promise.race([
            cdnSignalPromise,
            domImgLocator
              .waitFor({ state: "attached", timeout: 2500 })
              .then(async () => {
                const firstSrc = await domImgLocator.getAttribute("src").catch(() => null);
                if (firstSrc && /^https?:\/\//i.test(firstSrc)) {
                  try {
                    detectedCdnOrigin = new URL(firstSrc).origin;
                    lastDetectedCdnOrigin = detectedCdnOrigin;
                  } catch {
                    // Ігноруємо некоректний src
                  }
                }
              })
              .catch(() => {}),
            sleepWithAbort(2500, signal).catch(() => {}),
          ]);
        }

        const cdnOrigin = detectedCdnOrigin || lastDetectedCdnOrigin;
        return rawPaths.map((item) => resolveChapterPageUrl(item, cdnOrigin));
      }
    }

    // Запасний DOM-парсинг, якщо API глави не повернув сторінки вчасно
    const fallbackImages = await extractDomFallbackImages(page);
    if (fallbackImages.length > 0) {
      return fallbackImages;
    }

    const currentUrl = page.url();
    const pageTitle = await page.title().catch(() => "");

    if (currentUrl.includes("/login")) {
      throw new ChapterParseError(
        "Сайт перенаправив на сторінку входу. Оновіть авторизацію в налаштуваннях.",
        { retryable: false },
      );
    }

    if (pagesList && pagesList.length === 0) {
      throw new ChapterParseError("API повернув порожній список сторінок для глави.", {
        retryable: true,
      });
    }

    throw new ChapterParseError(
      `Не вдалося отримати сторінки глави (відкрито: ${currentUrl}${pageTitle ? ` — "${pageTitle}"` : ""}). Можливо сайт тимчасово перевантажений або спрацювало обмеження запитів.`,
      { retryable: true },
    );
  } finally {
    signal?.removeEventListener("abort", onAbort);
    await page.close().catch(() => {});
  }
};

export async function parseChapterImages(
  chapterUrl: string,
  options?: ParseChapterImagesOptions,
): Promise<string[]> {
  const maxAttempts = Math.max(1, options?.retries ?? 1);
  const signal = options?.signal;

  const runOnce = () => {
    if (options?.existingContext) {
      return scrapeChapterImagesFromContext(chapterUrl, options.existingContext, signal);
    }
    return withPersistentContext((context) =>
      scrapeChapterImagesFromContext(chapterUrl, context, signal),
    );
  };

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (signal?.aborted) {
      throw createAbortError();
    }

    try {
      return await runOnce();
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.name === "AbortError")) {
        throw err;
      }

      const isRetryable = err instanceof ChapterParseError ? err.retryable : true;
      if (!isRetryable || attempt === maxAttempts) {
        throw err;
      }

      const baseDelayMs = 2500 * Math.pow(2, attempt - 1);
      const delayMs =
        err instanceof ChapterParseError && err.retryAfterMs !== undefined
          ? Math.max(err.retryAfterMs, baseDelayMs)
          : baseDelayMs;

      options?.onRetry?.({
        attempt: attempt + 1,
        maxAttempts,
        delayMs,
        reason: err instanceof Error ? err.message : "Тимчасова помилка парсингу",
      });

      await sleepWithAbort(delayMs, signal);
    }
  }

  throw new Error("Не вдалося отримати сторінки глави");
}

const MAX_IMAGE_DOWNLOAD_ATTEMPTS = 3;

export async function downloadImage(imgUrl: string, signal?: AbortSignal): Promise<Buffer> {
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= MAX_IMAGE_DOWNLOAD_ATTEMPTS; attempt++) {
    if (signal?.aborted) {
      throw createAbortError();
    }

    let shouldRetry = false;
    let delayMs = 1000 * attempt;

    try {
      const response = await fetch(imgUrl, {
        headers: DEFAULT_HEADERS,
        ...(signal ? { signal } : {}),
      });

      if (response.ok) {
        const arrayBuffer = await response.arrayBuffer();
        return Buffer.from(arrayBuffer);
      }

      lastError = new Error(`Помилка ${response.status} під час завантаження ${imgUrl}`);
      shouldRetry = response.status === 429 || response.status >= 500;

      if (shouldRetry) {
        const retryAfterMs = parseRetryAfterMs(
          response.headers.get("retry-after") ?? undefined,
        );
        if (retryAfterMs !== undefined) {
          delayMs = retryAfterMs;
        }
      }
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.name === "AbortError")) {
        throw err;
      }
      lastError = err;
      shouldRetry = true;
    }

    if (!shouldRetry || attempt === MAX_IMAGE_DOWNLOAD_ATTEMPTS) {
      throw lastError instanceof Error
        ? lastError
        : new Error(`Не вдалося завантажити ${imgUrl}`);
    }

    await sleepWithAbort(delayMs, signal);
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`Не вдалося завантажити ${imgUrl}`);
}

export async function fetchCoverImage(
  coverUrl: string,
): Promise<{ buffer: Buffer; contentType: string }> {
  const response = await fetch(coverUrl, {
    headers: DEFAULT_HEADERS,
  });

  if (!response.ok) {
    throw new Error(`Не вдалося завантажити обкладинку (${response.status})`);
  }

  const contentType = response.headers.get("content-type") || "image/jpeg";
  const arrayBuffer = await response.arrayBuffer();
  return { buffer: Buffer.from(arrayBuffer), contentType };
}
