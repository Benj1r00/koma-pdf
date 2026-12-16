import { Link, NavLink } from "react-router-dom";
import { useAppSelector } from "../store/hooks.ts";
import styles from "./AppHeader.module.scss";

export function AppHeader() {
  const { mangas, groups } = useAppSelector((state) => state.manga);
  const ungroupedCount = mangas.filter((manga) => manga.groupId === null).length;
  const catalogItemsCount = groups.length + ungroupedCount;

  const ratedGroupsCount = groups.filter((group) => group.rating !== null).length;
  const ratedStandaloneCount = mangas.filter(
    (manga) => manga.groupId === null && manga.rating !== null,
  ).length;
  const totalRatedCount = ratedGroupsCount + ratedStandaloneCount;

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link to="/" className={styles.brand}>
          <img src="/favicon.svg" alt="" className={styles.brandIcon} />
          <span>Manga Archiver</span>
        </Link>

        <nav className={styles.tabs} aria-label="Основна навігація">
          <NavLink
            to="/"
            end
            className={({ isActive }) => `${styles.tab} ${isActive ? styles.tabActive : ""}`}
          >
            <span>Каталог і скачування</span>
            {catalogItemsCount > 0 && (
              <span className={styles.countBadge}>{catalogItemsCount}</span>
            )}
          </NavLink>

          <NavLink
            to="/ratings"
            className={({ isActive }) => `${styles.tab} ${isActive ? styles.tabActive : ""}`}
          >
            <span>Мій рейтинг</span>
            {totalRatedCount > 0 && (
              <span className={styles.countBadge}>{totalRatedCount}</span>
            )}
          </NavLink>

          <NavLink
            to="/stats"
            className={({ isActive }) => `${styles.tab} ${isActive ? styles.tabActive : ""}`}
          >
            <span>Статистика</span>
          </NavLink>

          <NavLink
            to="/settings"
            className={({ isActive }) => `${styles.tab} ${isActive ? styles.tabActive : ""}`}
          >
            <span>Налаштування</span>
          </NavLink>
        </nav>
      </div>
    </header>
  );
}
