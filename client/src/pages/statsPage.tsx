import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchArchiveStats } from "../api/mangaApi.ts";
import type { ArchiveStats } from "../types/manga.ts";
import styles from "./statsPage.module.scss";

const formatSizeGbAndMb = (bytes: number): { primary: string; compact: string } => {
  const gb = bytes / (1024 * 1024 * 1024);
  const mb = bytes / (1024 * 1024);

  if (gb >= 1) {
    return {
      primary: `${gb.toFixed(2)} ГБ`,
      compact: `${gb.toFixed(2)} ГБ`,
    };
  }

  return {
    primary: `${gb.toFixed(2)} ГБ`,
    compact: `${mb.toFixed(1)} МБ`,
  };
};

function StatsPage() {
  const [stats, setStats] = useState<ArchiveStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const handleRefresh = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await fetchArchiveStats();
      setStats(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не вдалося завантажити статистику");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetchArchiveStats()
      .then((data) => {
        if (active) {
          setStats(data);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Не вдалося завантажити статистику");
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

  const maxRatingCount = stats
    ? Math.max(1, ...stats.ratingDistribution.map((item) => item.count))
    : 1;

  const totalFormatted = stats ? formatSizeGbAndMb(stats.totalBytes) : null;
  const pdfFormatted = stats ? formatSizeGbAndMb(stats.pdfBytes) : null;
  const appDataFormatted = stats ? formatSizeGbAndMb(stats.appDataBytes) : null;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Міні-статистика архіву</h1>
        <button
          type="button"
          className={styles.refreshButton}
          disabled={isLoading}
          onClick={() => void handleRefresh()}
        >
          {isLoading ? "Оновлення..." : "Оновити"}
        </button>
      </header>

      {error && (
        <p className={styles.errorBox} role="alert">
          {error}
        </p>
      )}

      {stats && totalFormatted && pdfFormatted && appDataFormatted && (
        <>
          <section className={styles.kpiGrid} aria-label="Основні показники">
            <article className={styles.kpiCard}>
              <span className={styles.kpiLabel}>Скачано в архів (PDF)</span>
              <span className={`${styles.kpiValue} ${styles.kpiAccent}`}>
                {stats.convertedChaptersCount} глав
              </span>
              <span className={styles.kpiSubtext}>
                Повністю скачаних томів: {stats.convertedVolumesCount}
              </span>
            </article>

            <article className={styles.kpiCard}>
              <span className={styles.kpiLabel}>Розмір бібліотеки на диску</span>
              <span className={styles.kpiValue}>{totalFormatted.primary}</span>
              <span className={styles.kpiSubtext}>
                PDF: {pdfFormatted.compact} ({stats.pdfFilesCount} файлів) · Дані програми:{" "}
                {appDataFormatted.compact}
              </span>
              <span className={styles.kpiSubtext}>
                Папка: <code>{stats.libraryFolder}</code>{" "}
                <Link to="/settings" className={styles.settingsLink}>
                  (змінити)
                </Link>
              </span>
            </article>

            <article className={styles.kpiCard}>
              <span className={styles.kpiLabel}>Середня оцінка</span>
              <span className={`${styles.kpiValue} ${styles.kpiAccent}`}>
                {stats.averageRating !== null ? `★ ${stats.averageRating} / 10` : "—"}
              </span>
              <span className={styles.kpiSubtext}>
                Оцінено груп та окремих манг: {stats.ratedCount}
              </span>
            </article>
          </section>

          <section className={styles.card} aria-label="Розподіл оцінок">
            <h2 className={styles.cardTitle}>Розподіл оцінок</h2>
            <p className={styles.cardSubtitle}>
              Кількість груп та окремих манг для кожного балу від 10 до 1
            </p>

            {stats.ratedCount === 0 ? (
              <p className={styles.emptyChart}>
                Поки що немає виставлених оцінок — графік з'явиться після першої оцінки.
              </p>
            ) : (
              <div className={styles.chartList}>
                {stats.ratingDistribution.map((item) => {
                  const widthPercent =
                    item.count > 0 ? Math.max(6, Math.round((item.count / maxRatingCount) * 100)) : 0;
                  return (
                    <div key={item.score} className={styles.chartRow}>
                      <span className={styles.chartScore}>{item.score} ★</span>
                      <div className={styles.chartTrack}>
                        <div
                          className={styles.chartFill}
                          style={{ width: `${widthPercent}%` }}
                        />
                      </div>
                      <span className={styles.chartCount}>{item.count}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}

export default StatsPage;
