import { useEffect, useState, type SubmitEvent } from "react";
import {
  clearBrowserCache,
  fetchAppSettings,
  launchLoginBrowser,
  patchAppSettings,
} from "../api/mangaApi.ts";
import { useAppDispatch, useAppSelector } from "../store/hooks.ts";
import { checkUpdatesThunk } from "../store/slices/mangaSlice.ts";
import type { AppSettings } from "../types/manga.ts";
import { applyTheme, getStoredTheme, THEMES, type ThemeId } from "../utils/theme.ts";
import styles from "./settingsPage.module.scss";

const formatMb = (bytes: number): string => `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;

function SettingsPage() {
  const dispatch = useAppDispatch();
  const isCheckingUpdates = useAppSelector((state) => state.manga.isCheckingUpdates);

  const [activeTheme, setActiveTheme] = useState<ThemeId>(() => getStoredTheme());
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [folderInput, setFolderInput] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isClearingCache, setIsClearingCache] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchAppSettings()
      .then((data) => {
        if (!active) return;
        setSettings(data);
        setFolderInput(data.libraryFolder);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Не вдалося завантажити налаштування");
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const handleSelectTheme = (themeId: ThemeId) => {
    applyTheme(themeId);
    setActiveTheme(themeId);
  };

  const handleSaveFolder = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = folderInput.trim();
    if (!trimmed) {
      setError("Вкажіть шлях до папки з PDF.");
      return;
    }

    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await patchAppSettings({ libraryFolder: trimmed });
      setSettings(updated);
      setFolderInput(updated.libraryFolder);
      setNotice("Папку бібліотеки збережено.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не вдалося зберегти папку");
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetFolder = async () => {
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await patchAppSettings({ resetLibraryFolder: true });
      setSettings(updated);
      setFolderInput(updated.libraryFolder);
      setNotice("Скинуто на стандартну папку Downloads.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не вдалося скинути папку");
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleAutoCheck = async () => {
    if (!settings || isSaving) return;
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await patchAppSettings({
        autoCheckUpdates: !settings.autoCheckUpdates,
      });
      setSettings(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не вдалося оновити налаштування");
    } finally {
      setIsSaving(false);
    }
  };

  const handleManualUpdateCheck = async () => {
    setError(null);
    setNotice(null);
    try {
      const result = await dispatch(checkUpdatesThunk()).unwrap();
      setNotice(
        result.updatedMangaIds.length > 0
          ? `Перевірено ${result.checkedCount} манг — знайдено оновлення для ${result.updatedMangaIds.length}!`
          : `Перевірено ${result.checkedCount} манг — нових томів поки немає.`,
      );
    } catch (err) {
      setError(typeof err === "string" ? err : "Не вдалося перевірити оновлення");
    }
  };

  const handleClearCache = async () => {
    setIsClearingCache(true);
    setError(null);
    setNotice(null);
    try {
      const result = await clearBrowserCache();
      setSettings(result.settings);
      setNotice(`Очищено ${formatMb(result.freedBytes)} кешу браузера. Авторизацію збережено.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не вдалося очистити кеш");
    } finally {
      setIsClearingCache(false);
    }
  };

  const handleOpenLoginBrowser = async () => {
    setIsLoggingIn(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await launchLoginBrowser();
      setSettings(updated);
      setNotice("Сесію MangaLib оновлено.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не вдалося відкрити вікно входу");
    } finally {
      setIsLoggingIn(false);
    }
  };

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Налаштування</h1>

      {error && (
        <p className={styles.errorBox} role="alert">
          {error}
        </p>
      )}

      {notice && (
        <p className={styles.successBox} role="status">
          {notice}
        </p>
      )}

      <section className={styles.card} aria-label="Теми оформлення">
        <h2 className={styles.cardTitle}>Тема оформлення</h2>
        <p className={styles.cardSubtitle}>
          Виберіть палітру інтерфейсу — тема застосовується миттєво й зберігається в браузері
        </p>

        <div className={styles.themeGrid}>
          {THEMES.map((theme) => {
            const isActive = activeTheme === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                className={`${styles.themeCard} ${isActive ? styles.themeCardActive : ""}`}
                aria-pressed={isActive}
                onClick={() => handleSelectTheme(theme.id)}
              >
                <div
                  className={styles.themePreview}
                  style={{ backgroundColor: theme.preview.bg }}
                >
                  <div className={styles.previewTopBar}>
                    <div className={styles.previewDots}>
                      <span style={{ backgroundColor: theme.preview.text }} />
                      <span style={{ backgroundColor: theme.preview.text }} />
                    </div>
                    <div
                      className={styles.previewPill}
                      style={{ backgroundColor: theme.preview.accent }}
                    />
                  </div>
                  <div
                    className={styles.previewBox}
                    style={{ backgroundColor: theme.preview.surface }}
                  >
                    <div
                      className={styles.previewLine}
                      style={{ backgroundColor: theme.preview.text }}
                    />
                    <div
                      className={styles.previewButton}
                      style={{ backgroundColor: theme.preview.accent }}
                    />
                  </div>
                </div>

                <div className={styles.themeMeta}>
                  <span className={styles.themeName}>{theme.name}</span>
                  {isActive && <span className={styles.themeActiveBadge}>Активна</span>}
                </div>
                <span className={styles.themeDesc}>{theme.description}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className={styles.card} aria-label="Папка PDF">
        <h2 className={styles.cardTitle}>Папка з PDF-файлами на диску</h2>
        <p className={styles.cardSubtitle}>
          Використовується у вкладці «Статистика» для підрахунку розміру вашої бібліотеки
        </p>

        <form className={styles.folderForm} onSubmit={handleSaveFolder}>
          <input
            type="text"
            className={styles.folderInput}
            value={folderInput}
            onChange={(event) => setFolderInput(event.target.value)}
            placeholder="Наприклад: C:\Users\User\Downloads або D:\Manga"
            disabled={isLoading || isSaving}
            aria-label="Шлях до папки з PDF"
          />
          <div className={styles.actionsRow}>
            <button
              type="submit"
              className={styles.primaryButton}
              disabled={isLoading || isSaving}
            >
              {isSaving ? "Збереження..." : "Зберегти"}
            </button>
            <button
              type="button"
              className={styles.secondaryButton}
              disabled={isLoading || isSaving}
              onClick={() => void handleResetFolder()}
            >
              Скинути на Downloads
            </button>
          </div>
        </form>

        {settings && !settings.libraryFolderExists && (
          <p className={styles.folderWarning}>
            Увага: папка зараз не знайдена на диску, її розмір рахується як 0.
          </p>
        )}
      </section>

      <section className={styles.card} aria-label="Оновлення бібліотеки">
        <h2 className={styles.cardTitle}>Оновлення бібліотеки</h2>

        <div className={styles.settingRow}>
          <div className={styles.settingText}>
            <span className={styles.settingLabel}>
              Автоматично перевіряти нові томи при відкритті
            </span>
            <span className={styles.settingHint}>
              Коли вимкнено, програма відкривається миттєво без фонового запуску парсера
            </span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings?.autoCheckUpdates ?? true}
            className={`${styles.switchButton} ${
              settings?.autoCheckUpdates ? styles.switchButtonActive : ""
            }`}
            disabled={isLoading || isSaving}
            onClick={() => void handleToggleAutoCheck()}
          >
            <span className={styles.switchThumb} />
          </button>
        </div>

        <div className={styles.settingRow}>
          <div className={styles.settingText}>
            <span className={styles.settingLabel}>Ручна перевірка нових томів і глав</span>
            <span className={styles.settingHint}>
              Перевіряє всі збережені манги й допаршує нові глави, якщо вони з'явилися
            </span>
          </div>

          <button
            type="button"
            className={styles.secondaryButton}
            disabled={isCheckingUpdates}
            onClick={() => void handleManualUpdateCheck()}
          >
            {isCheckingUpdates ? "Перевірка..." : "Перевірити оновлення зараз"}
          </button>
        </div>
      </section>

      <section className={styles.card} aria-label="Акаунт і пам'ять">
        <h2 className={styles.cardTitle}>Акаунт MangaLib і кеш пам'яті</h2>

        <div className={styles.settingRow}>
          <div className={styles.settingText}>
            <div className={styles.actionsRow}>
              <span className={styles.settingLabel}>Сесія акаунту (для 18+ манг)</span>
              {settings && (
                <span
                  className={
                    settings.hasAuthProfile ? styles.statusBadgeOk : styles.statusBadgeWarn
                  }
                >
                  {settings.hasAuthProfile ? "Збережено" : "Не налаштовано"}
                </span>
              )}
            </div>
            <span className={styles.settingHint}>
              Відкриває вікно Chromium на mangalib.me — увійдіть, увімкніть 18+ і закрийте вікно
            </span>
          </div>

          <button
            type="button"
            className={styles.secondaryButton}
            disabled={isLoggingIn}
            onClick={() => void handleOpenLoginBrowser()}
          >
            {isLoggingIn ? "Очікуємо закриття браузера..." : "Увійти / оновити сесію (18+)"}
          </button>
        </div>

        <div className={styles.settingRow}>
          <div className={styles.settingText}>
            <span className={styles.settingLabel}>Кеш браузерів на диску</span>
            <span className={styles.settingHint}>
              {settings
                ? `Очищуваний кеш: ${formatMb(settings.cacheBytes)} · Загалом server/data: ${formatMb(settings.appDataBytes)} (логін і БД не видаляються)`
                : "Завантаження..."}
            </span>
          </div>

          <button
            type="button"
            className={styles.dangerSoftButton}
            disabled={isLoading || isClearingCache || (settings?.cacheBytes ?? 0) === 0}
            onClick={() => void handleClearCache()}
          >
            {isClearingCache ? "Очищення..." : "Очистити кеш"}
          </button>
        </div>
      </section>
    </main>
  );
}

export default SettingsPage;
